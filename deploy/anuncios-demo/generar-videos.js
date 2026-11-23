// 5 anuncios de demostración (negocios inventados) en 1080×1728 (10:16, el formato de la tablet vertical)
const { chromium } = require('playwright');
const fs = require('fs');
const D = __dirname;
const fuente = fs.readFileSync(require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64');

const base = (fondo, cuerpo) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${fuente}) format('woff2');font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1080px;height:1728px;overflow:hidden;font-family:Inter,sans-serif;color:#fff;position:relative;${fondo}}
.demo{position:absolute;bottom:34px;left:0;right:0;text-align:center;font-size:22px;letter-spacing:.18em;text-transform:uppercase;opacity:.55;font-weight:600}
.pill{display:inline-block;padding:16px 34px;border-radius:999px;font-weight:800;font-size:34px;letter-spacing:.02em}
@keyframes entra{from{opacity:0;transform:translateY(60px)}to{opacity:1;transform:none}}
@keyframes entraX{from{opacity:0;transform:translateX(-80px)}to{opacity:1;transform:none}}
@keyframes late{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes flota{0%,100%{transform:translate(-50%,0)}50%{transform:translate(-50%,-26px)}}
@keyframes vapor{0%{opacity:0;transform:translateY(20px)}40%{opacity:.9}100%{opacity:0;transform:translateY(-50px)}}
@keyframes brillo{0%,100%{opacity:.5;transform:scale(1)}50%{opacity:1;transform:scale(1.15)}}
@keyframes pesa{0%,100%{transform:translateY(0)}50%{transform:translateY(-90px)}}
@keyframes baila{0%,100%{transform:translateX(-50%) rotate(-12deg)}25%{transform:translateX(-50%) rotate(8deg) translateY(-30px)}50%{transform:translateX(-50%) rotate(-12deg)}75%{transform:translateX(-50%) rotate(10deg) translateY(-20px)}}
@keyframes rayas{from{background-position:0 0}to{background-position:170px 0}}
@keyframes pop{0%{opacity:0;transform:scale(.3)}70%{transform:scale(1.12)}100%{opacity:1;transform:scale(1)}}
@keyframes rueda{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes pedalea{0%{transform:translateX(-1100px)}35%,100%{transform:translateX(0)}}
@keyframes sube{from{transform:translateY(420px)}to{transform:none}}
@keyframes destello{0%,60%{left:-40%}100%{left:140%}}
.a{animation:entra .9s cubic-bezier(.2,.8,.2,1) both;animation-delay:var(--d,0s)}
.ax{animation:entraX .9s cubic-bezier(.2,.8,.2,1) both;animation-delay:var(--d,0s)}
.pulso{animation:late 1.6s ease-in-out infinite;animation-delay:var(--d,0s)}
.etq{font-size:28px;font-weight:700;letter-spacing:.3em;text-transform:uppercase}
</style></head><body>${cuerpo}<div class="demo">Anuncio de demostración · GoWayki</div></body></html>`;

const anuncios = {
  'cafe-volcan': base('background:radial-gradient(900px 700px at 50% 30%,#7c3f1d 0%,#2a120a 60%,#120805 100%)', `
    <svg style="position:absolute;top:210px;left:50%;transform:translateX(-50%);animation:flota 3s ease-in-out infinite" width="420" height="420" viewBox="0 0 200 200">
      <path d="M40 80h100v40a50 50 0 0 1-50 50h0a50 50 0 0 1-50-50z" fill="#f5e6d3"/>
      <path d="M140 92h14a18 18 0 0 1 0 36h-16" fill="none" stroke="#f5e6d3" stroke-width="10"/>
      <ellipse cx="90" cy="80" rx="50" ry="10" fill="#6b3418"/>
      <g style="animation:vapor 2s ease-out infinite"><path d="M70 60c-8-12 8-18 0-30" stroke="#f5e6d3" stroke-width="5" fill="none" stroke-linecap="round"/></g><g style="animation:vapor 2s ease-out .6s infinite"><path d="M92 60c-8-12 8-18 0-30" stroke="#f5e6d3" stroke-width="5" fill="none" stroke-linecap="round"/></g><g style="animation:vapor 2s ease-out 1.2s infinite"><path d="M114 60c-8-12 8-18 0-30" stroke="#f5e6d3" stroke-width="5" fill="none" stroke-linecap="round"/></g>
    </svg>
    <div style="position:absolute;top:720px;width:100%;text-align:center">
      <div class="etq a" style="color:#f6b26b;--d:.2s">Café de altura</div>
      <div class="a" style="font-size:150px;font-weight:900;line-height:1;margin-top:24px;letter-spacing:-.03em;--d:.4s">Café<br>Volcán</div>
      <div class="a" style="font-size:44px;margin-top:40px;color:#f5e6d3;font-weight:500;--d:.7s">Tu primer café del día,<br>a media cuadra del paradero</div>
      <div class="a" style="--d:1s;margin-top:70px"><div class="pill pulso" style="background:#f6b26b;color:#2a120a;--d:1.9s">2×1 en capuchinos · 7 a 10 a. m.</div></div>
    </div>`),

  'sillar-fitness': base('background:linear-gradient(160deg,#0b1d3a 0%,#0a0f1f 55%,#000 100%)', `
    <div style="position:absolute;top:-180px;right:-220px;width:760px;height:760px;border-radius:50%;background:radial-gradient(circle,#22d3ee55,transparent 65%);animation:brillo 2.4s ease-in-out infinite"></div>
    <div style="position:absolute;top:190px;left:90px">
      <div class="etq ax" style="color:#22d3ee;--d:.1s">Gimnasio · Arequipa</div>
      <div class="ax" style="font-size:176px;font-weight:900;line-height:.92;margin-top:30px;letter-spacing:-.04em;--d:.3s">SILLAR<br><span style="color:#22d3ee">FIT</span></div>
    </div>
    <svg style="position:absolute;top:760px;left:90px;animation:pesa 1.4s ease-in-out .8s infinite" width="900" height="200" viewBox="0 0 450 100">
      <rect x="20" y="40" width="410" height="20" rx="6" fill="#e2e8f0"/>
      <rect x="40" y="10" width="30" height="80" rx="8" fill="#22d3ee"/><rect x="80" y="22" width="20" height="56" rx="6" fill="#22d3ee"/>
      <rect x="380" y="10" width="30" height="80" rx="8" fill="#22d3ee"/><rect x="350" y="22" width="20" height="56" rx="6" fill="#22d3ee"/>
    </svg>
    <div style="position:absolute;top:1040px;left:90px;right:90px">
      <div class="a" style="font-size:72px;font-weight:800;line-height:1.1;--d:.6s">Tu primera semana<br><span style="color:#22d3ee;display:inline-block;animation:late 1s ease-in-out 1.5s infinite">GRATIS</span></div>
      <div class="a" style="font-size:40px;margin-top:30px;color:#cbd5e1;--d:.9s">Abierto de 5 a. m. a 11 p. m.<br>Clases de spinning y funcional</div>
      <div class="a" style="--d:1.1s;margin-top:56px"><div class="pill pulso" style="background:#22d3ee;color:#04212a;--d:2s">Escanea y reserva tu clase</div></div>
    </div>`),

  'rocoto-feliz': base('background:linear-gradient(180deg,#b91c1c 0%,#7f1d1d 60%,#3b0a0a 100%)', `
    <div style="position:absolute;inset:0;background:repeating-linear-gradient(45deg,#ffffff0d 0 60px,transparent 60px 120px);background-size:170px 170px;animation:rayas 2s linear infinite"></div>
    <svg style="position:absolute;top:170px;left:50%;transform:translateX(-50%) rotate(-12deg);animation:baila 2.2s ease-in-out infinite" width="380" height="460" viewBox="0 0 100 120">
      <path d="M50 22c22 0 36 18 36 44 0 30-18 50-36 50S14 96 14 66c0-26 14-44 36-44z" fill="#ef4444" stroke="#fff" stroke-width="2.5"/>
      <path d="M38 22c2-8 10-12 12-12s10 4 12 12" fill="#16a34a" stroke="#fff" stroke-width="2.5"/>
      <path d="M50 10V2" stroke="#16a34a" stroke-width="5" stroke-linecap="round"/>
      <circle cx="40" cy="60" r="4" fill="#fff"/><circle cx="60" cy="60" r="4" fill="#fff"/>
      <path d="M38 76q12 12 24 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>
    </svg>
    <div style="position:absolute;top:720px;width:100%;text-align:center">
      <div class="etq a" style="color:#fde68a;--d:.2s">Picantería</div>
      <div class="a" style="font-size:128px;font-weight:900;line-height:1;margin-top:26px;letter-spacing:-.03em;--d:.4s">El Rocoto<br>Feliz</div>
      <div class="a" style="font-size:46px;margin-top:40px;font-weight:600;color:#fee2e2;--d:.7s">Menú arequipeño del día</div>
      <div style="font-size:150px;font-weight:900;color:#fde68a;margin-top:10px;letter-spacing:-.03em;animation:pop .7s cubic-bezier(.2,.8,.2,1) 1s both">S/ 15</div>
      <div class="pill a" style="background:#fde68a;color:#7f1d1d;margin-top:20px;--d:1.3s">Entrada + segundo + refresco</div>
    </div>`),

  'rueda-libre': base('background:linear-gradient(170deg,#ecfccb 0%,#bef264 45%,#65a30d 100%);color:#14320a', `
    <div style="position:absolute;top:170px;left:90px;right:90px">
      <div class="etq a" style="color:#3f6212;--d:.1s">Movilidad sostenible</div>
      <div class="a" style="font-size:150px;font-weight:900;line-height:.95;margin-top:28px;letter-spacing:-.04em;--d:.3s">Rueda<br>Libre</div>
      <div class="a" style="font-size:46px;font-weight:600;margin-top:34px;--d:.6s">Bicicletas por hora<br>para recorrer la ciudad</div>
    </div>
    <div style="position:absolute;top:880px;left:130px;width:820px;animation:pedalea 8s cubic-bezier(.2,.8,.2,1) both"><svg width="820" height="480" viewBox="0 0 200 120">
      <g style="transform-origin:45px 80px;animation:rueda 1.2s linear infinite"><circle cx="45" cy="80" r="32" fill="none" stroke="#14320a" stroke-width="6"/><path d="M45 50v60M15 80h60M24 59l42 42M66 59l-42 42" stroke="#14320a" stroke-width="1.5"/></g>
      <g style="transform-origin:155px 80px;animation:rueda 1.2s linear infinite"><circle cx="155" cy="80" r="32" fill="none" stroke="#14320a" stroke-width="6"/><path d="M155 50v60M125 80h60M134 59l42 42M176 59l-42 42" stroke="#14320a" stroke-width="1.5"/></g>
      <path d="M45 80 L80 38 L125 38 L155 80 M80 38 L100 80 L125 38 M100 80 L45 80 M72 26h18 M120 38l-6-14h16" fill="none" stroke="#14320a" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
    </svg></div>
    <div style="position:absolute;bottom:130px;width:100%;text-align:center">
      <div class="pill pulso" style="background:#14320a;color:#d9f99d;--d:3s">Desde S/ 5 la hora · casco incluido</div>
    </div>`),

  'academia-cumbre': base('background:linear-gradient(165deg,#312e81 0%,#1e1b4b 55%,#0b0a24 100%)', `
    <svg style="position:absolute;bottom:0;left:0;animation:sube 1.4s cubic-bezier(.2,.8,.2,1) both" width="1080" height="700" viewBox="0 0 1080 700">
      <path d="M0 700 L300 260 L470 470 L700 120 L1080 700Z" fill="#4338ca" opacity=".55"/>
      <path d="M640 210 L700 120 L760 210 L730 190 L700 220 L670 190Z" fill="#fff" opacity=".85"/>
      <path d="M0 700 L220 430 L420 700Z" fill="#6366f1" opacity=".5"/>
    </svg>
    <div style="position:absolute;top:180px;left:90px;right:90px">
      <div class="etq a" style="color:#a5b4fc;--d:.3s">Preuniversitaria</div>
      <div class="a" style="font-size:140px;font-weight:900;line-height:.95;margin-top:28px;letter-spacing:-.04em;--d:.5s">Academia<br><span style="color:#facc15;position:relative;display:inline-block;overflow:hidden">Cumbre<i style="position:absolute;top:0;bottom:0;width:30%;background:linear-gradient(90deg,transparent,#fff8,transparent);animation:destello 2.5s ease-in-out 1.5s infinite;left:-40%"></i></span></div>
      <div class="a" style="font-size:50px;font-weight:700;margin-top:44px;line-height:1.2;--d:.8s">Ingresa a la universidad<br>que quieres</div>
      <div class="a" style="font-size:38px;margin-top:26px;color:#c7d2fe;--d:1s">Ciclo intensivo · inicio 1 de diciembre</div>
      <div class="a" style="--d:1.2s;margin-top:56px"><div class="pill pulso" style="background:#facc15;color:#1e1b4b;--d:2.1s">Matrícula con 20 % de descuento</div></div>
    </div>`),
};

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1728 }, deviceScaleFactor: 1 });
  for (const [nombre, html] of Object.entries(anuncios)) {
    await p.setContent(html);
    await p.evaluate(() => document.fonts.ready);
    const dir = `${D}/cuadros-${nombre}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    const FPS = 30, SEG = 8;
    for (let f = 0; f < FPS * SEG; f++) {
      await p.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), (f * 1000) / FPS);
      await p.screenshot({ path: `${dir}/${String(f).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 92 });
    }
    console.log(nombre);
  }
  await b.close();
})();
