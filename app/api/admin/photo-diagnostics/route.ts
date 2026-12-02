import sharp from "sharp";
import {readPrivatePhoto} from "@/lib/private-photo-store";
import {activeCharacterPhoto,photoCharacters} from "@/lib/character-photo-identity";
import {readReplicatePhotoSchema,summarizePhotoSchema,photoParameters} from "@/lib/replicate-photo-schema";
import {engineStudyLabels,isPhotoAssessment} from "@/lib/photo-assessment";
import {requireOwner} from "@/lib/owner-auth";
import {companionDb} from "@/lib/companion-storage";
import {requestedPhotoTable,type RequestedPhoto} from "@/lib/requested-photos";
import {parsePhotoPlan} from "@/lib/phone-photography";

const headers={"Cache-Control":"private, no-store"};
type Trace=RequestedPhoto & {
  prediction_id:string|null;
  comparison_label:string|null;
  request_text:string;
  capture_context:{request?:string;outfit?:string;location?:string;activity?:string}|null;
  submitted_input:{
    version?:string;style?:string;plan?:unknown;provider?:"fal";
    falSettings?:{scale:number;image_size:{width:number;height:number};enable_safety_checker:boolean};
    input?:Record<string,unknown>;
    engine?:{revision?:number;profile?:string;structured?:unknown;fixture?:string;variant?:string};
    decision?:{source?:string;suggestion?:unknown};
    identity?:{model?:string;trigger?:string};
    providerResult?:{status:"succeeded"|"failed"|"canceled";version?:string;seconds?:number};
  }|null;
};

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview" ||
      process.env.SUPABASE_URL?.replace(/\/$/,"")!=="https://mvkpgxqpcwsrdiqywohk.supabase.co") {
    return new Response(null,{status:404,headers});
  }
  const query=new URL(request.url).searchParams;
  const id=query.get("job");
  const engineStudy=query.get("study")==="engine";
  if (id!==null && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
    return Response.json({error:"Invalid photo job."},{status:400,headers});
  }
  try {
    const token=process.env.REPLICATE_API_TOKEN;
    const [rows,models]=await Promise.all([
      companionDb<Trace[]>(requestedPhotoTable+
      "?select=id,thread,origin,status,created_at,delivered_at,image_path,failure_code,prediction_id,request_text,capture_context,submitted_input,comparison_label"+
      (id ? "&id=eq."+id+"&limit=1" : engineStudy
        ? "&comparison_label=in.("+engineStudyLabels.join(",")+")&order=thread.asc,created_at.asc&limit=100"
        : "&order=created_at.desc&limit=25")),
      Promise.all(photoCharacters.map(async character=>{
        const config=await activeCharacterPhoto(character);
        if (!config) return {character,available:false as const};
        const {model,version,trigger}=config;
        const summary=token ? await readReplicatePhotoSchema(config,token).catch(()=>summarizePhotoSchema(config))
          : summarizePhotoSchema(config);
        return {character,available:true as const,model,version,trigger,...summary};
      })),
    ]);
    const reservations=rows.length ? await companionDb<{event_key:string;cents:number}[]>(
      "erika_usage_reservations?select=event_key,cents&event_key=in.("+rows.map(row=>"requested-photo:"+row.id).join(",")+")"
    ).catch(()=>null) : [];
    const reserved=new Map(reservations?.map(row=>[row.event_key,row.cents]));
    const imageName=id && rows[0]?.image_path?.match(/^\/api\/photos\/([a-zA-Z0-9_.-]+)$/)?.[1];
    const outputDimensions=imageName ? await readPrivatePhoto(imageName).then(async original=>{
      const {width,height}=await sharp(original.bytes,{limitInputPixels:20_000_000}).metadata();
      return width && height ? {width,height} : null;
    }).catch(()=>null) : null;
    return Response.json({provider:"Replicate",models,outputDimensions,jobs:rows.map(row=>{
      const input=row.submitted_input?.input;
      const plan=parsePhotoPlan(row.submitted_input?.plan);
      const prompt=typeof input?.prompt==="string" ? input.prompt : "";
      const model=models.find(model=>model.available && model.character===row.thread && model.version===row.submitted_input?.version);
      const checker=model?.available ? model.checker : undefined;
      const submittedChecker=input?.disable_safety_checker;
      const fal=row.submitted_input?.provider==="fal";
      const falSettings=row.submitted_input?.falSettings;
      const safetyChecker=fal && falSettings ? (falSettings.enable_safety_checker ? "enabled" : "disabled") : !input ? "unknown" : checker?.supported!==true ? "unknown"
        : Object.hasOwn(input,"disable_safety_checker") ? submittedChecker===false ? "enabled" : submittedChecker===true ? "disabled" : "unknown"
        : checker.default;
      return {
        provider:fal ? "fal.ai" : "Replicate",
        purpose:isPhotoAssessment(row.comparison_label) ? "assessment" : row.comparison_label ? "comparison" : row.origin,
        engineTrace:id && row.submitted_input?.engine ? {
          ...row.submitted_input.engine,originalRequest:row.request_text,finalPrompt:prompt,
        } : undefined,
        assessmentCase:isPhotoAssessment(row.comparison_label) ? row.comparison_label : undefined,
        studyFixture:row.submitted_input?.engine?.fixture,
        studyVariant:row.submitted_input?.engine?.variant,
        assessmentPrompt:id && isPhotoAssessment(row.comparison_label) && prompt ? prompt : undefined,
        safetyChecker,reservedCents:reserved.get("requested-photo:"+row.id) ?? null,
        id:row.id,character:row.thread,origin:row.origin,status:row.status,createdAt:row.created_at,
        deliveredAt:row.delivered_at,image:row.image_path,failure:row.failure_code,
        providerPredictionId:row.prediction_id,version:row.submitted_input?.version,style:row.submitted_input?.style,
        identity:row.submitted_input?.identity,providerResult:row.submitted_input?.providerResult,
        plan,
        interpretation:{source:row.submitted_input?.decision?.source,suggestion:parsePhotoPlan(row.submitted_input?.decision?.suggestion)},
        capturedScene:{location:!!row.capture_context?.location,outfit:!!row.capture_context?.outfit,activity:!!row.capture_context?.activity},
        promptLength:prompt.length || null,continuityOutfitIncluded:/\bWearing\s/.test(prompt),
        parameters:falSettings ? {lora_scale:falSettings.scale,aspect_ratio:falSettings.image_size.width+"×"+falSettings.image_size.height} : photoParameters(input),
      };
    })},{headers});
  } catch {
    return Response.json({error:"Photo diagnostics unavailable."},{status:503,headers});
  }
}
