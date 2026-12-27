import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const db = createClient("https://tdvlozjvrporsjuolqkf.supabase.co", "sb_publishable_Y7naoL1Lg_pgiYe_3tIfng_cVnjFs3x", {auth:{storageKey:"mukashov-course"}});
const message = document.querySelector("#message");
const auth = document.querySelector("#auth");
const buy = document.querySelector("#buy");
const download = document.querySelector("#download");
const viewer = crypto.randomUUID();
async function request(action) {
    const {data,error} = await db.functions.invoke("course-finik",{body:{action,viewer}});
    if (error) {
        const reason = await error.context?.json?.().catch(()=>null);
        if(reason?.error==="ALREADY_WATCHING") throw Error("Урок уже открыт в другом окне. Закройте его и повторите через полторы минуты.");
        throw Error(reason?.error === "NOT_READY" ? "Материалы готовятся. Оплата пока закрыта." : "Сервис временно недоступен. Попробуйте ещё раз.");
    }
    return data;
}
async function handle(control, action) {
    control.disabled = true;
    try { await action(); } catch (error) { message.textContent = error.message; }
    finally { control.disabled = false; }
}
auth.onsubmit = event => {
    event.preventDefault();
    handle(event.submitter, async () => {
        const {error} = await db.auth.signInWithOtp({email:auth.elements.email.value.trim(),options:{emailRedirectTo:location.origin+location.pathname}});
        if(error) throw Error("Не удалось отправить письмо. Попробуйте позже.");
        message.textContent = "Откройте ссылку из письма, чтобы продолжить.";
    });
};
async function init() {
    const {data:{session}} = await db.auth.getSession();
    if(buy) {
        buy.onclick = () => handle(buy,async () => {
            if(!session) { auth.hidden=false; auth.elements.email.focus(); return; }
            const order=await request("buy");
            location.assign(order.paid?"lesson.html":order.url);
        });
        if(session && (await request("status")).paid) { buy.textContent="Открыть урок"; buy.onclick=()=>location.assign("lesson.html"); }
        return;
    }
    if(!session) { auth.hidden=false; message.textContent="Войдите с почтой, указанной при покупке."; return; }
    message.textContent="Проверяем оплату…";
    for(let attempt=0;attempt<12;attempt++) {
        if((await request("status")).paid) {
            const {videoId}=await request("video");
            message.textContent="";
            document.querySelector("#stage").append(Object.assign(document.createElement("div"),{id:"player"}));
            window.onYouTubeIframeAPIReady=()=>new window.YT.Player("player",{videoId,playerVars:{controls:0,disablekb:1,fs:0,playsinline:1,origin:location.origin},events:{
                onStateChange:event=>{ if(event.data===window.YT.PlayerState.ENDED) download.hidden=false; },
                onError:()=>{message.textContent="Не удалось воспроизвести видео. Обновите страницу или напишите на growfinansy@gmail.com.";}
            }});
            const timer=setInterval(async () => {
                try { await request("video"); } catch(error) {
                    clearInterval(timer);
                    document.querySelector("#stage").replaceChildren();
                    message.textContent=error.message;
                }
            },30000);
            const script=document.createElement("script");
            script.src="https://www.youtube.com/iframe_api";
            document.head.append(script);
            download.onclick=()=>handle(download,async()=>location.assign((await request("excel")).url));
            return;
        }
        await new Promise(resolve=>setTimeout(resolve,2500));
    }
    message.textContent="Оплата пока не подтверждена. Если вы уже оплатили, обновите страницу через минуту.";
}
init().catch(error=>{ message.textContent=error.message; });
