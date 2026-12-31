const HOSTS = new Set(["pannuholistic.com", "www.pannuholistic.com"]);
const FROM = "website@notifications.pannuholistic.com";
const TO = "info@pannuholistic.com";
const MAX_BYTES = 16000;
function reply(status, message, extra={}) {
  return Response.json({success:status===200,message,...extra},{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
async function parseBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error("empty");
  const parts=[]; let size=0;
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();throw Error("too_large");}
      parts.push(value);
    }
  } finally {reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  const data=JSON.parse(new TextDecoder().decode(bytes));
  if (!data||typeof data!=="object"||Array.isArray(data))throw Error("invalid");
  return data;
}
function string(data,key,max,required=false) {
  if(data[key]===undefined&&!required)return "";
  if(typeof data[key]!=="string")throw Error("invalid");
  const clean=data[key].trim();
  if(clean.length>max||(required&&!clean)||/\0/.test(clean))throw Error("invalid");
  return clean;
}
function esc(s){return s.replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname!=="/api/contact"||!HOSTS.has(url.hostname))return reply(404,"Not found");
    if(request.method!=="POST")return reply(405,"Method not allowed");
    if(request.headers.get("Origin")!==url.origin)return reply(403,"Request not allowed");
    if(!request.headers.get("Content-Type")?.startsWith("application/json"))return reply(415,"Invalid content type");
    let name,email,phone,interest,message,token;
    try{
      const data=await parseBody(request);
      if(data.website)return reply(403,"Request not allowed");
      name=string(data,"name",120,true);email=string(data,"email",254,true);
      phone=string(data,"phone",50,true);interest=string(data,"interest",120);message=string(data,"message",2000);
      token=string(data,"cf-turnstile-response",2048,true);
      if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||/[\r\n]/.test(name+phone+interest)||!/[0-9]/.test(phone))throw Error("invalid");
    }catch{return reply(400,"Please check your details and complete verification.");}
    if(!env.TURNSTILE_SECRET)return reply(503,"Verification temporarily unavailable.");
    let verification;
    try{
      const payload=new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token});
      const ip=request.headers.get("CF-Connecting-IP");if(ip)payload.set("remoteip",ip);
      const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:payload,signal:AbortSignal.timeout(10000)});
      if(!check.ok)throw Error("verify");
      verification=await check.json();
    }catch{return reply(403,"Verification failed. Please try again.");}
    if(verification.success!==true||verification.action!=="contact"||verification.hostname!==url.hostname||!HOSTS.has(verification.hostname))return reply(403,"Verification failed. Please try again.");
    const subject="Pannu Holistic website appointment request";
    const fields=[["Name",name],["Email",email],["Phone",phone],["Topic",interest||"Not specified"],["Message",message||"No message"]];
    const text=fields.map(([k,v])=>k+": "+v).join("\n\n");
    const html="<h2>Website appointment request</h2>"+fields.map(([k,v])=>"<p><strong>"+k+":</strong> "+esc(v).replace(/\r?\n/g,"<br>")+"</p>").join("");
    try {
      const delivery=await env.EMAIL.send({from:{email:FROM,name:"Pannu Holistic Website"},to:TO,replyTo:email,subject,text,html});
      if(!delivery?.messageId)throw Error("missing receipt");
      return reply(200,"Your request was sent.",{deliveryId:delivery.messageId});
    }catch(e){console.error(JSON.stringify({event:"contact_email_failed",code:typeof e?.code==="string"?e.code:"send_failed"}));return reply(502,"Unable to send. Please call 415.755.5549.");}
  }
};
