const crypto = require("crypto");
const express = require("express");
const { createClient } = require("@supabase/supabase-js");
const { install } = require("./routeRegistry");
const { resolveChatIdentity } = require("./chatIdentityResolver");
const { verifyAccessToken } = require("./guliCustomAuth");
const URL_ = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
const KEY = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "").trim();
const SECRET = String(process.env.WEB_PUSH_INTERNAL_SECRET || "").trim();
const PUB = String(process.env.WEB_PUSH_VAPID_PUBLIC_KEY || "").trim();
const PRIV = String(process.env.WEB_PUSH_VAPID_PRIVATE_KEY || "").trim();
const SUBJECT = String(process.env.WEB_PUSH_VAPID_SUBJECT || "mailto:support@gulii.uz").trim();
const GATEWAY = String(process.env.WEB_PUSH_GATEWAY_URL || "https://guli-gateway.parizodabaxtiyorov.workers.dev").replace(/\/+$/, "");
let supabase;
function db() {
  if (!URL_ || !KEY) throw new Error("Web Push Supabase credentials missing");
  if (!supabase) supabase = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return supabase;
}
function eq(a,b) { const x=Buffer.from(String(a||"")), y=Buffer.from(String(b||"")); return x.length===y.length && crypto.timingSafeEqual(x,y); }
function dec(v) { if (!/^[A-Za-z0-9_-]+$/.test(String(v||""))) throw Error("Bad base64url"); return Buffer.from(v,"base64url"); }
function enc(v) { return Buffer.from(v).toString("base64url"); }
function hkdf(ikm,salt,info,len) { return Buffer.from(crypto.hkdfSync("sha256",ikm,salt,info,len)); }
function privateKey() {
  const raw=dec(PRIV); if(raw.length!==32) throw Error("VAPID private key must be 32 bytes");
  const ecdh=crypto.createECDH("prime256v1");
  ecdh.setPrivateKey(raw);
  const publicBytes=dec(PUB);
  if(publicBytes.length!==65 || !ecdh.getPublicKey().equals(publicBytes)) throw Error("VAPID public/private keys do not match");
  const der=Buffer.concat([Buffer.from("3041020100301306072a8648ce3d020106082a8648ce3d030107042730250201010420","hex"),raw]);
  return crypto.createPrivateKey({key:der,format:"der",type:"pkcs8"});
}
function jwt(endpoint) {
  const origin=new URL(endpoint).origin, now=Math.floor(Date.now()/1000);
  const h=enc(JSON.stringify({typ:"JWT",alg:"ES256"}));
  const p=enc(JSON.stringify({aud:origin,exp:now+43200,sub:SUBJECT}));
  const input=h+"."+p;
  const sig=crypto.sign("sha256",Buffer.from(input),{key:privateKey(),dsaEncoding:"ieee-p1363"});
  return input+"."+enc(sig);
}
function encrypt(row,payload) {
  const ua=dec(row.p256dh), auth=dec(row.auth);
  if(ua.length!==65||auth.length!==16) throw Error("Invalid subscription keys");
  const e=crypto.createECDH("prime256v1"); e.generateKeys();
  const as=e.getPublicKey(), shared=e.computeSecret(ua);
  const ikm=hkdf(shared,auth,Buffer.concat([Buffer.from("WebPush: info\0"),ua,as]),32);
  const salt=crypto.randomBytes(16);
  const cek=hkdf(ikm,salt,Buffer.from("Content-Encoding: aes128gcm\0"),16);
  const nonce=hkdf(ikm,salt,Buffer.from("Content-Encoding: nonce\0"),12);
  const plain=Buffer.concat([Buffer.from(JSON.stringify(payload)),Buffer.from([2])]);
  if(plain.length>3800) throw Error("Push payload too large");
  const c=crypto.createCipheriv("aes-128-gcm",cek,nonce);
  const data=Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]);
  const head=Buffer.alloc(21); salt.copy(head); head.writeUInt32BE(4096,16); head.writeUInt8(as.length,20);
  return Buffer.concat([head,as,data]);
}
async function send(row,payload) {
  const endpoint=String(row.endpoint||""); if(new URL(endpoint).protocol!=="https:") throw Error("HTTPS endpoint required");
  const r=await fetch(endpoint,{method:"POST",headers:{
    Authorization:"vapid t="+jwt(endpoint)+", k="+PUB,
    "Content-Type":"application/octet-stream","Content-Encoding":"aes128gcm",TTL:"86400",Urgency:"normal"
  },body:encrypt(row,payload),signal:AbortSignal.timeout(12000)});
  if(r.status===404||r.status===410) return {expired:true};
  if(!r.ok) throw Error("Push provider HTTP "+r.status);
  return {sent:true};
}
function internal(req,res,next) {
  const h=String(req.headers.authorization||""); const t=h.startsWith("Bearer ")?h.slice(7):"";
  if(!SECRET||!eq(t,SECRET)) return res.status(401).json({success:false});
  next();
}
function identity(req) {
  const x=resolveChatIdentity(req);
  if(x&&x.verified&&Number.isSafeInteger(Number(x.telegramId))) return {id:String(x.telegramId),type:String(x.authType||"customer")};
  const header=String(req.headers.authorization||"");
  if(header.startsWith("Bearer ")) {
    try {
      const claims=verifyAccessToken(header.slice(7).trim());
      if(claims&&claims.sub) return {id:claims.telegram_id?String(claims.telegram_id):("user:"+String(claims.sub)),type:"access_token"};
    } catch {}
  }
  return null;
}
function adminAuthorized(req) {
  const header=String(req.headers.authorization||"");
  if(!header.startsWith("Bearer ")||!process.env.ADMIN_SECRET) return false;
  try {
    const [body,sig]=header.slice(7).trim().split(".");
    if(!body||!sig) return false;
    const expected=crypto.createHmac("sha256",String(process.env.ADMIN_SECRET).trim()).update(body).digest("base64url");
    if(!eq(sig,expected)) return false;
    const claims=JSON.parse(Buffer.from(body,"base64url").toString("utf8"));
    return claims.role==="admin"&&Number(claims.exp)>Date.now();
  } catch { return false; }
}
function adminPayload(req) {
  const header=String(req.headers.authorization||"");
  if(!header.startsWith("Bearer ")||!process.env.ADMIN_SECRET) return null;
  try {
    const [body,sig]=header.slice(7).trim().split(".");
    const expected=crypto.createHmac("sha256",String(process.env.ADMIN_SECRET).trim()).update(body).digest("base64url");
    if(!body||!sig||!eq(sig,expected)) return null;
    const claims=JSON.parse(Buffer.from(body,"base64url").toString("utf8"));
    return claims.role==="admin"&&Number(claims.exp)>Date.now()?claims:null;
  } catch { return null; }
}
const ADMIN_SUBSCRIBER_ID="admin";
async function queueAdminPush(eventId,notification) {
  if(!globalThis.__GULI_WEB_PUSH_NOTIFY__) return {queued:false,reason:"not_configured"};
  return globalThis.__GULI_WEB_PUSH_NOTIFY__({subscriberId:ADMIN_SUBSCRIBER_ID,eventId,notification});
}
function valid(s) {
  try { return new URL(s.endpoint).protocol==="https:" && String(s.endpoint).length<=2048 && dec(s.keys.p256dh).length===65 && dec(s.keys.auth).length===16; }
  catch { return false; }
}
install("get","/api/web-push/vapid-public-key",(req,res)=>{
  if(!PUB||!PRIV) return res.status(503).json({success:false,code:"WEB_PUSH_NOT_CONFIGURED"});
  res.set("Cache-Control","public, max-age=300").json({success:true,data:{publicKey:PUB}});
});
install("get","/api/admin/web-push/status",async(req,res)=>{
  if(!adminAuthorized(req)) return res.status(401).json({success:false,message:"Admin sessiyasi tasdiqlanmadi."});
  try {
    const {data,error}=await db().from("web_push_subscriptions").select("id").eq("subscriber_id",ADMIN_SUBSCRIBER_ID).eq("auth_type","admin").limit(50);
    if(error) throw error;
    res.json({success:true,data:{devices:(data||[]).length,subscribed:(data||[]).length>0}});
  } catch(e) { console.error("[Admin WebPush status]",e.message); res.status(500).json({success:false,message:"Admin push holatini olishda xatolik."}); }
});
install("post","/api/admin/web-push/subscribe",async(req,res)=>{
  if(!adminAuthorized(req)) return res.status(401).json({success:false,message:"Admin sessiyasi tasdiqlanmadi."});
  const s=req.body&&req.body.subscription;
  if(!valid(s)) return res.status(400).json({success:false,message:"Push obunasi noto‘g‘ri."});
  try {
    const endpoint=new URL(s.endpoint).href;
    const {error}=await db().from("web_push_subscriptions").upsert({
      subscriber_id:ADMIN_SUBSCRIBER_ID,auth_type:"admin",endpoint,
      p256dh:s.keys.p256dh,auth:s.keys.auth,
      expiration_time:s.expirationTime?new Date(s.expirationTime).toISOString():null,
      user_agent:String(req.headers["user-agent"]||"").slice(0,500),
      updated_at:new Date().toISOString(),last_seen_at:new Date().toISOString()
    },{onConflict:"subscriber_id,endpoint"});
    if(error) throw error;
    res.status(201).json({success:true});
  } catch(e) { console.error("[Admin WebPush subscribe]",e.message); res.status(500).json({success:false,message:"Admin qurilmasini ro‘yxatdan o‘tkazib bo‘lmadi."}); }
});
install("delete","/api/admin/web-push/subscribe",async(req,res)=>{
  if(!adminAuthorized(req)) return res.status(401).json({success:false,message:"Admin sessiyasi tasdiqlanmadi."});
  const endpoint=String(req.body&&req.body.endpoint||"");
  if(!endpoint||endpoint.length>2048) return res.status(400).json({success:false});
  try {
    const {error}=await db().from("web_push_subscriptions").delete().eq("subscriber_id",ADMIN_SUBSCRIBER_ID).eq("endpoint",endpoint);
    if(error) throw error;
    res.json({success:true});
  } catch(e) { console.error("[Admin WebPush unsubscribe]",e.message); res.status(500).json({success:false}); }
});
install("post","/api/admin/web-push/test",async(req,res)=>{
  if(!adminAuthorized(req)) return res.status(401).json({success:false,message:"Admin sessiyasi tasdiqlanmadi."});
  const result=await queueAdminPush("admin-test:"+crypto.randomUUID(),{
    title:"GULI MARKET — test bildirishnomasi",
    body:"Admin qurilmangiz Web Push xabarlarini qabul qilishga tayyor! 🌸",
    url:"/admin",
    tag:"guli-admin-push-test"
  });
  if(!result?.queued) return res.status(502).json({success:false,message:"Test bildirishnomasi navbatga qo‘yilmadi."});
  res.json({success:true,message:"Test bildirishnomasi yuborish navbatiga qo‘yildi."});
});
install("post","/api/web-push/subscribe",async(req,res)=>{
  const who=identity(req), s=req.body&&req.body.subscription;
  if(!who) return res.status(401).json({success:false,message:"Mijoz sessiyasi tasdiqlanmadi."});
  if(!valid(s)) return res.status(400).json({success:false,message:"Push obunasi noto‘g‘ri."});
  try {
    const endpoint=new URL(s.endpoint).href;
    const existing=await db().from("web_push_subscriptions") .select("id,subscriber_id").eq("endpoint",endpoint).eq("subscriber_id",who.id).maybeSingle();
    if(existing.error) throw existing.error;
    if(existing.data && String(existing.data.subscriber_id)!==who.id) return res.status(409).json({success:false,message:"Bu brauzer obunasi boshqa mijoz akkauntiga bog‘langan."});
    if(!existing.data) {
      const {data:owned,error:countError}=await db().from("web_push_subscriptions").select("id").eq("subscriber_id",who.id).limit(20);
      if(countError) throw countError;
      if((owned||[]).length>=20) return res.status(429).json({success:false,message:"Bitta akkaunt uchun 20 ta qurilma limiti mavjud."});
    }
    const {error}=await db().from("web_push_subscriptions").upsert({
      subscriber_id:who.id,auth_type:who.type,endpoint,
      p256dh:s.keys.p256dh,auth:s.keys.auth,expiration_time:s.expirationTime?new Date(s.expirationTime).toISOString():null,
      user_agent:String(req.headers["user-agent"]||"").slice(0,500),updated_at:new Date().toISOString(),last_seen_at:new Date().toISOString()
    },{onConflict:"subscriber_id,endpoint"});
    if(error) throw error;
    res.status(201).json({success:true});
  } catch(e) { console.error("[WebPush subscribe]",e.message); res.status(500).json({success:false,message:"Obunani saqlab bo‘lmadi."}); }
});
install("delete","/api/web-push/subscribe",async(req,res)=>{
  const who=identity(req), endpoint=String(req.body&&req.body.endpoint||"");
  if(!who) return res.status(401).json({success:false});
  if(!endpoint||endpoint.length>2048) return res.status(400).json({success:false});
  try { const {error}=await db().from("web_push_subscriptions").delete().eq("subscriber_id",who.id).eq("endpoint",endpoint); if(error)throw error; res.json({success:true}); }
  catch(e){console.error("[WebPush unsubscribe]",e.message);res.status(500).json({success:false});}
});
install("post","/api/internal/web-push/dispatch",internal,async(req,res)=>{
  const id=String(req.body&&req.body.subscriberId||""), event=String(req.body&&req.body.eventId||""), payload=req.body&&req.body.notification;
  if(!id||!event||!payload||typeof payload!=="object") return res.status(400).json({success:false});
  if(!PUB||!PRIV) return res.status(503).json({success:false,code:"WEB_PUSH_NOT_CONFIGURED"});
  try {
    const {data:rows,error}=await db().from("web_push_subscriptions").select("id,endpoint,p256dh,auth").eq("subscriber_id",id).limit(20);
    if(error)throw error;
    let sent=0, expired=0, failed=0;
    for(const row of rows||[]) {
      const key=event+":"+row.id;
      const claim=await db().from("web_push_deliveries").insert({delivery_key:key,subscriber_id:id,subscription_id:row.id,status:"processing"});
      if(claim.error&&String(claim.error.code)==="23505") continue;
      if(claim.error)throw claim.error;
      try {
        const result=await send(row,payload);
        if(result.expired){expired++;await db().from("web_push_subscriptions").delete().eq("id",row.id);}
        else sent++;
        await db().from("web_push_deliveries").update({status:result.expired?"expired":"sent",sent_at:new Date().toISOString()}).eq("delivery_key",key);
      } catch(e) {
        failed++; await db().from("web_push_deliveries").delete().eq("delivery_key",key);
        console.warn("[WebPush delivery]",e.message);
      }
    }
    if(failed) return res.status(502).json({success:false,sent,failed,expired});
    res.json({success:true,sent,expired});
  } catch(e){console.error("[WebPush dispatch]",e.message);res.status(502).json({success:false});}
});
function pushOrderUpdate(req,res,next) {
  const originalJson = res.json.bind(res);
  res.json = function(body) {
    if (body && body.success && body.data) {
      const order = body.data;
      const subscriberId = String(order.telegram_id || (order.auth_user_id ? "user:" + order.auth_user_id : ""));
      if (subscriberId && subscriberId !== "0") {
        const isPayment = String(req.path || "").endsWith("/payment");
        const payment = String(order.payment_status || "pending").toLowerCase();
        const bodyText = isPayment
          ? (payment === "verified" ? "Buyurtmangiz to‘lovi tasdiqlandi." : "To‘lov cheki rad etildi. Iltimos, chekni tekshiring.")
          : ("Buyurtma № " + String(order.order_number || order.id || "") + " holati: " + String(order.status || "yangilandi"));
        const eventId = "order:" + String(order.id || order.order_number || "") + ":" + String(order.updated_at || Date.now()) + ":" + (isPayment ? "payment" : "status");
        Promise.resolve(globalThis.__GULI_WEB_PUSH_NOTIFY__ && globalThis.__GULI_WEB_PUSH_NOTIFY__({
          subscriberId,
          eventId,
          notification: {
            title: isPayment ? "To‘lov holati yangilandi" : "Buyurtma holati yangilandi",
            body: bodyText,
            url: "/",
            tag: eventId,
          },
        })).catch((error) => console.warn("[WebPush order event]", error.message));
      }
    }
    return originalJson(body);
  };
  next();
}
const originalPost = express.application.post;
express.application.post = function webPushAdminOrderRoute(path, ...handlers) {
  if (path === "/api/orders" && handlers.length) {
    const wrapped = handlers.map((handler, index) => {
      if (index !== handlers.length - 1) return handler;
      return async function notifyAdminOnNewOrder(req,res,next) {
        const originalJson=res.json.bind(res);
        res.json=function(body) {
          if(body&&body.success&&body.data&&Number(res.statusCode||200)<400) {
            const order=body.data;
            const orderNo=String(order.order_number||order.id||"");
            Promise.resolve(queueAdminPush("admin-new-order:"+orderNo+":"+String(order.created_at||Date.now()),{
              title:"GULI MARKET — yangi buyurtma 🛍️",
              body:"Buyurtma № "+orderNo+" • "+Math.round(Number(order.total||0)).toLocaleString("uz-UZ")+" so‘m",
              url:"/admin",
              tag:"guli-admin-order-"+orderNo
            })).catch(e=>console.warn("[Admin WebPush order]",e.message));
          }
          return originalJson(body);
        };
        return handler(req,res,next);
      };
    });
    return originalPost.call(this,path,...wrapped);
  }
  return originalPost.call(this,path,...handlers);
};
const originalPut = express.application.put;
express.application.put = function webPushOrderRoute(path, ...handlers) {
  if (path === "/api/admin/orders/:id" || path === "/api/admin/orders/:id/payment") {
    return originalPut.call(this, path, pushOrderUpdate, ...handlers);
  }
  return originalPut.call(this, path, ...handlers);
};

globalThis.__GULI_WEB_PUSH_NOTIFY__=async({subscriberId,notification,eventId})=>{
  if(!subscriberId||!SECRET) return {queued:false,reason:"not_configured"};
  try {
    const r=await fetch(GATEWAY+"/_internal/web-push/enqueue",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+SECRET},body:JSON.stringify({subscriberId:String(subscriberId),notification,eventId:String(eventId||crypto.randomUUID())}),signal:AbortSignal.timeout(8000)});
    if(!r.ok) throw Error("Cloudflare Queue HTTP "+r.status);
    return await r.json();
  } catch(e){console.warn("[WebPush enqueue]",e.message);return {queued:false,reason:"enqueue_failed"};}
};
