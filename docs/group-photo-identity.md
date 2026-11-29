# Group photo identity separation

The staging pair trial stacked both LoRAs globally. The resulting faces and
hair converged. The failed image is retained as a comparison baseline.

| Technique | What to test | Trade-off |
| --- | --- | --- |
| Regional LoRA conditioning | Route each matching LoRA to a disjoint person region with regional weight application, plus a shared unconditioned background. | Better single-scene interaction. Requires a compatible runner and validation against these exact FLUX weights. Regional text alone does not isolate globally applied weights. |
| Separate generation and masked inpainting | Generate each subject using only her pinned model, then insert on a common plate through a person mask and protect the other subject pixels. | Strong identity isolation. Pose, perspective, occlusion, and contact shadows need planning. |
| Character-specific reference conditioning | Attach one approved identity reference to its subject crop, paired with that subject's mask and a separate unconditioned or protected room plate. | Can stabilize face, hair, and physique, but a global reference can bleed. The earlier illustrative room trial omitted Erika, so use approved photorealistic references with controlled strength. |
| Multi-stage composition | Choose a shared camera and lighting, build a plate, place the separately generated subjects, then harmonize shadows and edges outside identity regions. | Most auditable first trial. Costs more per finished image and needs private intermediate assets. |

The staging planner allows two or three separate approved versions. The
initial layout is left/right, or left/center/right for three. Positions are
independent of identity, so the review can reverse subject order. The plan
requires disjoint masks, and the compositor must preserve accepted face,
hair, and physique regions during final blending. A future Mia version must
be approved in her own slot before it can be planned.

Before enabling group rendering, run controlled portraits and full-body
reviews in both pair orders, check for swaps and look-alike features, then
validate a three-character full-body scene. Compare faces, hair color and
texture, and physique against each approved solo control under matched
lighting and framing. The planning endpoint never dispatches a prediction.
