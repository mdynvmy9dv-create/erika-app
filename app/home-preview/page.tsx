import PhoneHome from "../phone-home";

export default async function HomePreview({searchParams}:{searchParams:Promise<{customize?:string}>}) {
  const {customize}=await searchParams;
  return <PhoneHome preview={customize!=="1"} customize={customize==="1"}/>;
}
