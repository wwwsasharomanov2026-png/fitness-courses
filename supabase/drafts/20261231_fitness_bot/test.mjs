import assert from 'node:assert/strict';
let handler;
const env = { TELEGRAM_BOT_TOKEN:'TEST', TELEGRAM_WEBHOOK_SECRET:'TEST_SECRET', OPENAI_API_KEY:'TEST_KEY', SUPABASE_ANON_KEY:'TEST_ANON', SUPABASE_SERVICE_ROLE_KEY:'TEST_ADMIN'};
globalThis.Deno={env:{get:key=>env[key]},serve:fn=>{handler=fn}};
let sent=[], requests=[], modelMode='429', catalogMode='live';
const programs=[
['Похудение за 4 недели',149],['Набор мышечной массы',169],['Тело с нуля',129],['Сила и выносливость',149],['Функциональный тренинг',149],['Силовая программа для девушек',149],
].map(([title,price])=>({title,price,currency:'BYN',description:'Тестовое описание'}));
globalThis.fetch=async (url,op={})=>{
  url=String(url);requests.push(url);
  if(url.startsWith('https://api.telegram.org/botTEST/')){
    const meth=url.split('/').at(-1);if(meth==='sendMessage')sent.push(JSON.parse(op.body));return Response.json({ok:true});
  }
  if(url.startsWith('https://kkxfgdjzwtfcnkzdbawt.supabase.co/rest/v1/programs?'))return catalogMode==='live'?Response.json(programs):Response.json({error:'mock outage'},{status:503});
  if(url.startsWith('https://kkxfgdjzwtfcnkzdbawt.supabase.co/rest/v1/'))return Response.json([]);
  if(url==='https://api.openai.com/v1/responses') {
    if(modelMode==='429')return Response.json({error:'mock quota'},{status:429});
    if(modelMode==='malformed')return Response.json({output_text:'invalid'});
    return Response.json({output_text:JSON.stringify({reply:'Тестовый ответ',is_about_user:false,goal:null,experience:null,training_place:null})});
  }
  throw new Error('unexpected network '+url);
};
await import('./bot.mjs');
assert.ok(handler);
const post=async update=>{
  sent=[];requests=[];
  const res=await handler(new Request('https://test.invalid/',{method:'POST',headers:{'x-telegram-bot-api-secret-token':'TEST_SECRET','content-type':'application/json'},body:JSON.stringify(update)}));
  assert.deepEqual(await res.json(),{ok:true});return sent.at(-1);
};
const message=raw=>post({message:{chat:{id:123},from:{id:123},text:raw}});
const callback=data=>post({callback_query:{id:'fake',message:{chat:{id:123}},data}});
const aiCalls=()=>requests.filter(x=>x.includes('api.openai.com')).length;
let r=await message('/start');assert.match(r.text,/тренировочный кабинет/);assert.equal(aiCalls(),0);
r=await message('Какие есть программы?');assert.match(r.text,/Функциональный тренинг/);assert.match(r.text,/Силовая программа для девушек/);assert.match(r.text,/169 BYN/);assert.equal(aiCalls(),0);
catalogMode='offline';r=await message('Сколько стоят программы?');assert.match(r.text,/не удалось получить актуальный каталог/);assert.match(r.text,/уточняется/);assert.match(r.text,/Силовая программа для девушек/);assert.doesNotMatch(r.text,/\d+ BYN/);assert.equal(aiCalls(),0);
catalogMode='live';r=await message('Как подобрать программу?');assert.equal(r.reply_markup.inline_keyboard.length,6);assert.equal(aiCalls(),0);
r=await callback('e:crossfit');assert.match(r.reply_markup.inline_keyboard[0][0].callback_data,/p:crossfit:new/);
r=await callback('p:crossfit:new');assert.match(r.reply_markup.inline_keyboard[0][0].callback_data,/r:crossfit:new:gym/);
r=await callback('r:crossfit:new:home');assert.match(r.text,/Функциональный тренинг/);assert.match(r.text,/рассчитаны на зал/);assert.equal(aiCalls(),0);
r=await callback('r:women_strength:some:mix');assert.match(r.text,/Силовая программа для девушек/);assert.match(r.text,/зал/);
r=await message('Что входит в онлайн-ведение?');assert.match(r.text,/ОНЛАЙН-ВЕДЕНИЕ/);assert.equal(aiCalls(),0);
r=await message('Как связаться с тренером?');assert.match(r.text,/@sanya_up/);assert.equal(aiCalls(),0);
r=await message('Мне нужен совет по жиму');assert.match(r.text,/AI-ответ недоступен/);assert.equal(aiCalls(),1);assert.ok(r.reply_markup.inline_keyboard);
modelMode='malformed';r=await message('Сколько отдыхать между подходами?');assert.match(r.text,/Не удалось подготовить AI-ответ/);assert.equal(aiCalls(),1);
modelMode='success';r=await message('Сколько отдыхать между подходами?');assert.equal(r.text,'Тестовый ответ');assert.equal(aiCalls(),1);
const rejected=await handler(new Request('https://test.invalid/',{method:'POST',body:'{}'}));assert.equal(rejected.status,401);
console.log('PASS: 14 mocked scenarios; no live network/model or Telegram messages.');
