// The website chat widget: a self-contained script customers embed with
// <script src="https://…/w/CODE/widget.js" async></script>. It draws a floating chat button (inside a
// shadow root so the host page's CSS can't break it) and an optional greeting bubble. Clicking opens
// /w/CODE, which counts the click and forwards to WhatsApp.
import type { LinkWidget } from './whatsapp.schema.js';

/** JSON that is safe inside a <script>: no "</script>" or HTML comment openers can break out. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028|\u2029/g, '');
}

export function widgetScript(opts: { code: string; url: string; widget: LinkWidget }): string {
  const config = scriptJson({ code: opts.code, url: opts.url, ...opts.widget });
  return `(function(){
var c=${config};
var w=window;w.__rgWaWidgets=w.__rgWaWidgets||{};if(w.__rgWaWidgets[c.code])return;w.__rgWaWidgets[c.code]=1;
function start(){
var host=document.createElement('div');host.setAttribute('data-rg-wa',c.code);
var side=c.position==='left'?'left':'right';
host.style.cssText='position:fixed;bottom:20px;'+side+':20px;z-index:2147483000;';
var root=host.attachShadow?host.attachShadow({mode:'open'}):host;
var css='*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}'
+'.b{width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;background:'+c.color+';color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,.25);transition:transform .15s}'
+'.b:hover{transform:scale(1.06)}.b:focus-visible{outline:3px solid #111;outline-offset:2px}'
+'.g{position:absolute;bottom:68px;'+side+':0;width:260px;background:#fff;color:#111;border-radius:12px;padding:14px 14px 12px;box-shadow:0 6px 24px rgba(0,0,0,.18);font-size:14px;line-height:1.4;display:none}'
+'.g.o{display:block}.x{position:absolute;top:6px;right:8px;border:0;background:none;font-size:18px;line-height:1;color:#666;cursor:pointer;padding:2px}'
+'.t{margin:0 18px 10px 0;white-space:pre-wrap}.c{width:100%;border:0;border-radius:8px;padding:9px 10px;background:'+c.color+';color:#fff;font-weight:600;font-size:14px;cursor:pointer}';
var icon='<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.7 14.9L2 22l5.2-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3.1.8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
var wrap=document.createElement('div');
wrap.innerHTML='<style>'+css+'</style><div class="g" role="dialog" aria-live="polite"><button class="x" aria-label="Close">\\u00d7</button><p class="t"></p><button class="c"></button></div><button class="b"></button>';
root.appendChild(wrap);
var g=wrap.querySelector('.g'),b=wrap.querySelector('.b');
wrap.querySelector('.t').textContent=c.greeting||'';
wrap.querySelector('.c').textContent=c.button_text||'Chat on WhatsApp';
b.innerHTML=icon;b.setAttribute('aria-label',c.button_text||'Chat on WhatsApp');b.title=c.button_text||'Chat on WhatsApp';
function open(){w.open(c.url+'?src=widget','_blank','noopener');}
b.addEventListener('click',open);
wrap.querySelector('.c').addEventListener('click',open);
var key='rgwa-closed-'+c.code;
wrap.querySelector('.x').addEventListener('click',function(){g.className='g';try{sessionStorage.setItem(key,'1')}catch(e){}});
var closed=false;try{closed=sessionStorage.getItem(key)==='1'}catch(e){}
if(c.greeting&&!closed)setTimeout(function(){g.className='g o'},Math.max(0,c.delay_sec||0)*1000);
document.body.appendChild(host);
}
if(document.body)start();else document.addEventListener('DOMContentLoaded',start);
})();
`;
}
