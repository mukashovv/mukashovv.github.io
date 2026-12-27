import { createClient } from "npm:@supabase/supabase-js@2";
import { Signer } from "npm:@mancho.devs/authorizer";

const cors = {"Access-Control-Allow-Origin":"https://mukashov.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
function reply(status:number, data:object) {
  return Response.json(data,{status,headers:cors});
}
Deno.serve(async req => {
  if (req.method==="OPTIONS") return new Response(null,{headers:cors});
  if (req.method!=="POST") return reply(405,{error:"METHOD"});
  try {
    const url=Deno.env.get("SUPABASE_URL")!;
    const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply(401,{error:"AUTH_REQUIRED"});
    const {data:{user},error}=await db.auth.getUser(token);
    if (error || !user) return reply(401,{error:"AUTH_REQUIRED"});
    const {action,viewer}=await req.json();
    const bucket=db.storage.from("super-course");
    const videoId=Deno.env.get("COURSE_YOUTUBE_ID") || "";
    const {data:paid,error:lookupError}=await db.from("super_course_orders").select("id").eq("buyer",user.id).not("transaction_id","is",null).limit(1);
    if (lookupError) throw Error("ACCESS");
    if (action==="status") return reply(200,{paid:Boolean(paid?.length)});
    if (action==="video" || action==="excel") {
      if (!paid?.length) return reply(403,{error:"PAYMENT_REQUIRED"});
      if (action==="video") {
        const lease=await db.rpc("super_course_watch",{p_buyer:user.id,p_viewer:viewer});
        if(lease.error) throw Error("VIEWER");
        if(!lease.data) return reply(409,{error:"ALREADY_WATCHING"});
      }
      if (action==="video") return /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? reply(200,{videoId}) : reply(409,{error:"NOT_READY"});
      const {data,error}=await bucket.createSignedUrl("SuperTable.xlsx",120,{download:"SuperTable.xlsx"});
      if(error) throw Error("ASSET");
      return reply(200,{url:data.signedUrl});
    }
    if(action!=="buy") return reply(400,{error:"ACTION"});
    if(paid?.length) return reply(200,{paid:true});
    const {data:assets,error:assetError}=await bucket.list("");
    if(assetError || !(/^[a-zA-Z0-9_-]{11}$/.test(videoId) && assets?.some(asset=>asset.name==="SuperTable.xlsx" && asset.metadata?.size>0))) return reply(409,{error:"NOT_READY"});
    const apiKey=Deno.env.get("FINIK_API_KEY");
    const privateKey=Deno.env.get("FINIK_PRIVATE_KEY") || Deno.env.get("FINIK_PRIVATE_PEM");
    const accountId=Deno.env.get("FINIK_ACCOUNT_ID");
    if (!apiKey || !privateKey || !accountId) throw Error("CONFIG");
    const {data:order,error:orderError}=await db.from("super_course_orders").insert({buyer:user.id}).select("id,amount").single();
    if (orderError) throw Error("ORDER");
    const endpoint=new URL("https://api.acquiring.averspay.kg/v1/payment");
    const body={Amount:order.amount,CardType:"FINIK_QR",PaymentId:order.id,RedirectUrl:"https://mukashov.com/super_course/lesson.html",Lang:"ru",
      Data:{accountId,name_en:"SuperTable",description:"SuperTable Excel course",webhookUrl:url+"/functions/v1/course-finik-webhook"}};
    const headers={"x-api-key":apiKey,"x-api-timestamp":String(Date.now())};
    const signature=await new Signer({httpMethod:"POST",path:endpoint.pathname,headers:{Host:endpoint.host,...headers},body,queryStringParameters:undefined}).sign(privateKey.replaceAll("\\n","\n"));
    const response=await fetch(endpoint,{method:"POST",headers:{...headers,signature,"content-type":"application/json"},body:JSON.stringify(body),redirect:"manual"});
    const location=response.headers.get("location");
    if (response.status!==302 || !location || new URL(location).protocol!=="https:") throw Error("GATEWAY");
    return reply(200,{url:location});
  } catch { return reply(503,{error:"FINIK_UNAVAILABLE"}); }
});
