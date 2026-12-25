import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "https://kkxfgdjzwtfcnkzdbawt.supabase.co";
function getServiceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return keys.default || Object.values(keys)[0] || "";
  } catch { return ""; }
}
const SERVICE_KEY = getServiceKey();
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const encoder = new TextEncoder();
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,content-type", "Access-Control-Allow-Methods": "POST,OPTIONS", "Content-Type": "application/json" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
async function validateInitData(raw: string) {
  if (!BOT_TOKEN || !raw || raw.length > 8192) throw new Error("Telegram authorization is unavailable");
  const params = new URLSearchParams(raw), hash = params.get("hash");
  if (!hash) throw new Error("Missing Telegram signature");
  params.delete("hash");
  const check = [...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  const secretKey = await crypto.subtle.importKey("raw", encoder.encode("WebAppData"), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const secret = await crypto.subtle.sign("HMAC", secretKey, encoder.encode(BOT_TOKEN));
  const key = await crypto.subtle.importKey("raw", secret, {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(check)));
  const expected = [...signature].map(x=>x.toString(16).padStart(2,"0")).join("");
  if (expected.length !== hash.length) throw new Error("Invalid Telegram signature");
  let mismatch = 0;
  for (let i=0;i<expected.length;i++) mismatch |= expected.charCodeAt(i) ^ hash.charCodeAt(i);
  if (mismatch !== 0) throw new Error("Invalid Telegram signature");
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || Date.now()/1000-authDate>86400 || authDate>Date.now()/1000+60) throw new Error("Telegram session expired. Reopen the Mini App.");
  const userRaw = params.get("user"); if(!userRaw)throw new Error("Telegram user is missing");
  let user: Record<string, unknown>;
  try { user = JSON.parse(userRaw); } catch { throw new Error("Telegram user data is invalid"); }
  if (!Number.isSafeInteger(Number(user.id)) || Number(user.id) <= 0) throw new Error("Telegram user ID is invalid");
  return user;
}
async function db(path:string,method="GET",body?:unknown,prefer?:string){
  if(!SERVICE_KEY)throw new Error("Server database key is not configured");
  const headers:Record<string,string>={apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY};
  if(body!==undefined)headers["Content-Type"]="application/json";if(prefer)headers.Prefer=prefer;
  const res=await fetch(SUPABASE_URL+"/rest/v1/"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await res.text();if(!res.ok)throw new Error("Database error "+res.status+": "+text.slice(0,250));return text?JSON.parse(text):null;
}
async function rpc(name:string,args:Record<string,unknown>){return db("rpc/"+name,"POST",args);}
async function readJsonBody(req: Request) {
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (declaredLength > 32768) throw new Error("Request body is too large");
  const reader = req.body?.getReader();
  if (!reader) throw new Error("Request body is missing");
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 32768) {
      await reader.cancel();
      throw new Error("Request body is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid request body");
    return value as Record<string, unknown>;
  } catch {
    throw new Error("Invalid JSON request body");
  }
}


async function optionalUserLibrary(userId:string){
  try{return await db("sasha_up_user_library?user_id=eq."+userId+"&select=custom_workout_plans,favorite_exercises,updated_at,revision");}
  catch(error){
    const message=error instanceof Error?error.message:String(error);
    if(/Database error 404|PGRST205|Could not find the table|relation .* does not exist|schema cache/i.test(message))return null;
    throw error;
  }
}

function sanitizeUserLibrary(value: unknown) {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
  const rawPlans = Array.isArray(source.custom_workout_plans) ? source.custom_workout_plans : [];
  if (rawPlans.length > 50) throw new Error("Слишком много сохранённых планов.");
  const plans = rawPlans.map((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Некорректный план тренировки.");
    const plan = raw as Record<string, unknown>;
    const id = String(plan.id || ""), name = String(plan.name || "").trim();
    if (!/^custom-[a-z0-9-]{1,80}$/i.test(id) || !name || name.length > 60 || !Array.isArray(plan.exercises) || plan.exercises.length < 1 || plan.exercises.length > 25) throw new Error("Проверь название и упражнения в сохранённом плане.");
    const exercises = plan.exercises.map((rawExercise) => {
      if (!rawExercise || typeof rawExercise !== "object" || Array.isArray(rawExercise)) throw new Error("Некорректное упражнение в плане.");
      const exercise = rawExercise as Record<string, unknown>;
      const exerciseName = String(exercise.name || "").trim();
      const sets = Number(exercise.sets), rest = Number(exercise.rest);
      const reps = String(exercise.reps || "").trim();
      if (!exerciseName || exerciseName.length > 120 || !Number.isInteger(sets) || sets < 1 || sets > 10 || !Number.isInteger(rest) || rest < 0 || rest > 600 || !reps || reps.length > 20) throw new Error("Проверь параметры упражнений в плане.");
      return { name: exerciseName, sets, reps, unit: String(exercise.unit || "").slice(0, 12), rest, raw: String(exercise.raw || exerciseName).slice(0, 120) };
    });
    return { id, name, exercises, updated_at: typeof plan.updated_at === "string" && Number.isFinite(Date.parse(plan.updated_at)) ? new Date(plan.updated_at).toISOString() : new Date().toISOString() };
  });
  const rawFavorites = Array.isArray(source.favorite_exercises) ? source.favorite_exercises : [];
  if (rawFavorites.length > 100) throw new Error("Слишком много избранных упражнений.");
  const favorites = [...new Set(rawFavorites.map((item) => {
    if (typeof item !== "string" || !item.trim() || item.length > 120) throw new Error("Некорректное избранное упражнение.");
    return item.trim();
  }))];
  const result = { custom_workout_plans: plans, favorite_exercises: favorites };
  if (encoder.encode(JSON.stringify(result)).length > 100000) throw new Error("Данные библиотеки слишком большие.");
  return result;
}

async function requireAccount(telegramId:number){
  const links=await db("sasha_up_telegram_accounts?telegram_user_id=eq."+telegramId+"&select=user_id,chat_id");
  if(!Array.isArray(links)||links.length!==1)throw new Error("Сначала свяжи Telegram с аккаунтом SASHA UP на сайте.");
  return links[0];
}
Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({error:"Method not allowed"},405);
  try{
    const raw=(req.headers.get("authorization")||"").replace(/^tma\s+/i,"");
    const telegramUser=await validateInitData(raw);
    const account=await requireAccount(Number(telegramUser.id));
    const input=await readJsonBody(req),userId=account.user_id,action=String(input.action||"");
    if(action==="bootstrap"){
      const [profiles,progressRows,active,stats,libraryRows]=await Promise.all([
        db("sasha_up_member_profiles?user_id=eq."+userId+"&select=goal,experience,training_place,preferred_days,notes"),
        db("workout_progress?user_id=eq."+userId+"&select=progress_data,updated_at"),
        db("workout_sessions?user_id=eq."+userId+"&finished_at=is.null&select=id,user_id,program_name,program_slug,program_week,program_day,workout_date,started_at,finished_at&order=started_at.desc&limit=1"),
        rpc("sasha_up_miniapp_stats",{p_user_id:userId}),
        optionalUserLibrary(userId)
      ]);
      const progressData=progressRows?.[0]?.progress_data||{};
      const measurements=Array.isArray(progressData.sashaUpMeasurements)?progressData.sashaUpMeasurements:[];
      const session=active?.[0]||null;
      const sets=session?await db("workout_logs?user_id=eq."+userId+"&workout_session_id=eq."+session.id+"&select=id,exercise,set_number,reps,weight_kg&order=created_at.asc"): [];
      return json({telegram_user:{id:telegramUser.id,first_name:telegramUser.first_name},profile:profiles?.[0]||{},measurements,active_session:session,active_sets:sets||[],stats:stats||{},user_library:sanitizeUserLibrary(libraryRows?.[0]||{}),library_available:Array.isArray(libraryRows),library_revision:Number(libraryRows?.[0]?.revision||0)});
    }
    if(action==="save_user_library"){
      const library=sanitizeUserLibrary(input.library);
      const revision=Number(input.revision);
      if(!Number.isSafeInteger(revision)||revision<0)throw new Error("Некорректная версия библиотеки. Перезапусти приложение.");
      const saved=await rpc("sasha_up_save_user_library",{p_user_id:userId,p_expected_revision:revision,p_custom_workout_plans:library.custom_workout_plans,p_favorite_exercises:library.favorite_exercises});
      return json(saved);
    }
    if(action==="start_workout"){
      const active=await db("workout_sessions?user_id=eq."+userId+"&finished_at=is.null&select=id&limit=1");
      if(active?.length)throw new Error("У тебя уже есть активная тренировка.");
      const slug=String(input.program_slug||"");
      const weekNo=Number(input.program_week||0);
      const dayCode=String(input.program_day||"");
      let programName="Свободная тренировка";
      if(slug){
        if(!/^[a-z0-9-]{1,60}$/.test(slug))throw new Error("Некорректная программа.");
        const found=await db("programs?slug=eq."+slug+"&select=id,title,is_published&limit=1");
        const program=found?.[0];
        if(!program)throw new Error("Программа не найдена.");
        const orders=await db("orders?user_id=eq."+userId+"&program_id=eq."+program.id+"&status=eq.paid&archived_at=is.null&select=id&limit=1");
        if(!orders?.length)throw new Error("Эта программа недоступна. Сначала оплати её и дождись подтверждения.");
        if((weekNo>0)||dayCode){
          if(!Number.isInteger(weekNo)||weekNo<1||weekNo>16||!["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].includes(dayCode))throw new Error("Некорректный день программы.");
          const contentRows=await db("program_content?program_id=eq."+program.id+"&select=content&limit=1");
          const weeks=contentRows?.[0]?.content?.weeks||[];
          const week=weeks[weekNo-1];
          const weekText=Array.isArray(week)?week[1]:week?.content;
          const normalized=String(weekText||"").replace(/\\n/g,"\n");
          const dayPattern=new RegExp("(?:^|\\n)\\s*"+dayCode+"\\s*:");
          if(!week||!dayPattern.test(normalized))throw new Error("Этот день не найден в выбранной неделе программы.");
        }
        programName=program.title;
      } else if(weekNo||dayCode) throw new Error("Нельзя выбрать день без программы.");
      const rows=await db("workout_sessions","POST",{user_id:userId,program_name:programName,program_slug:slug||null,program_week:weekNo||null,program_day:dayCode||null,workout_date:new Date().toISOString().slice(0,10)},"return=representation");
      return json({session:rows[0]});
    }
    if(action==="save_set"){
      const sessionId=String(input.session_id||""),exercise=String(input.exercise||"").trim(),setNo=Number(input.set_number),reps=Number(input.reps),weight=input.weight_kg===null?null:Number(input.weight_kg),clientId=String(input.client_set_id||"");
      if(!/^[0-9a-f-]{36}$/i.test(sessionId)||!/^[0-9a-f-]{36}$/i.test(clientId)||!exercise||exercise.length>120||!Number.isInteger(setNo)||setNo<1||setNo>30||!Number.isInteger(reps)||reps<1||reps>100||(weight!==null&&(!Number.isFinite(weight)||weight<0||weight>2000)))throw new Error("Проверь данные подхода.");
      // Reconcile a previously committed request before requiring an active session.
      // This lets a retry succeed if another client finished the workout after the first
      // request reached the database but its response was lost.
      const priorEvents=await db("sasha_up_miniapp_set_events?user_id=eq."+userId+"&client_set_id=eq."+clientId+"&select=workout_session_id,workout_log_id&limit=1");
      const priorEvent=priorEvents?.[0];
      if(priorEvent){
        if(priorEvent.workout_session_id!==sessionId)throw new Error("Этот запрос уже относится к другой тренировке.");
        if(priorEvent.workout_log_id){
          const priorLogs=await db("workout_logs?id=eq."+priorEvent.workout_log_id+"&user_id=eq."+userId+"&select=id,exercise,set_number,reps,weight_kg&limit=1");
          if(priorLogs?.[0])return json({set:priorLogs[0],sets_refresh_pending:true,already_saved:true});
        }
      }
      const sessions=await db("workout_sessions?id=eq."+sessionId+"&user_id=eq."+userId+"&finished_at=is.null&select=id");
      if(!sessions?.length)throw new Error("Активная тренировка не найдена.");
      const saved=await rpc("sasha_up_miniapp_save_set",{p_user_id:userId,p_client_set_id:clientId,p_workout_session_id:sessionId,p_exercise:exercise,p_set_number:setNo,p_reps:reps,p_weight_kg:weight});
      let sets=null;
      try{
        sets=await db("workout_logs?user_id=eq."+userId+"&workout_session_id=eq."+sessionId+"&select=id,exercise,set_number,reps,weight_kg&order=created_at.asc");
      }catch(refreshError){
        console.warn("Workout set saved; session list refresh deferred:",refreshError);
      }
      return json({set:saved,sets:sets||undefined,sets_refresh_pending:!sets});
    }
    if(action==="delete_set"){
      const sessionId=String(input.session_id||""),setId=String(input.set_id||"");
      if(!/^[0-9a-f-]{36}$/i.test(sessionId)||!/^[0-9a-f-]{36}$/i.test(setId))throw new Error("Некорректный подход. Обнови приложение и попробуй снова.");
      const sessions=await db("workout_sessions?id=eq."+sessionId+"&user_id=eq."+userId+"&finished_at=is.null&select=id&limit=1");
      if(!sessions?.length)throw new Error("Удалять подходы можно только в активной тренировке.");
      const existing=await db("workout_logs?id=eq."+setId+"&user_id=eq."+userId+"&workout_session_id=eq."+sessionId+"&select=id&limit=1");
      if(!existing?.length)throw new Error("Подход уже удалён или не найден.");
      const deleted=await db("workout_logs?id=eq."+setId+"&user_id=eq."+userId+"&workout_session_id=eq."+sessionId,"DELETE",undefined,"return=representation");
      if(!deleted?.length){
        const verified=await db("workout_logs?id=eq."+setId+"&user_id=eq."+userId+"&workout_session_id=eq."+sessionId+"&select=id&limit=1");
        if(verified?.length)throw new Error("Не удалось подтвердить удаление подхода.");
      }
      const sets=await db("workout_logs?user_id=eq."+userId+"&workout_session_id=eq."+sessionId+"&select=id,exercise,set_number,reps,weight_kg&order=created_at.asc");
      return json({ok:true,deleted_set_id:setId,sets:sets||[]});
    }
    if(action==="finish_workout"){
      const sessionId=String(input.session_id||"");
      if(!/^[0-9a-f-]{36}$/i.test(sessionId))throw new Error("Некорректная тренировка. Обнови приложение и попробуй снова.");
      const rows=await db("workout_sessions?id=eq."+sessionId+"&user_id=eq."+userId+"&select=id,finished_at&limit=1");
      if(!rows?.length)throw new Error("Тренировка не найдена.");
      if(rows[0].finished_at)return json({ok:true,already_finished:true});
      const updated=await db("workout_sessions?id=eq."+sessionId+"&user_id=eq."+userId+"&finished_at=is.null","PATCH",{finished_at:new Date().toISOString()},"return=representation");
      if(!updated?.length){
        const verified=await db("workout_sessions?id=eq."+sessionId+"&user_id=eq."+userId+"&select=id,finished_at&limit=1");
        if(verified?.[0]?.finished_at)return json({ok:true,already_finished:true});
        throw new Error("Не удалось подтвердить завершение тренировки.");
      }
      return json({ok:true});
    }
    if(action==="exercise_history"){
      const exercise=String(input.exercise||"").trim();
      if(!exercise||exercise.length>120)throw new Error("Укажи название упражнения.");
      const escaped=exercise.replace(/\\/g,"\\\\").replace(/"/g,'\\"');
      const filter='eq."'+escaped+'"';
      const rows=await db("workout_logs?user_id=eq."+userId+"&exercise="+encodeURIComponent(filter)+"&select=exercise,set_number,reps,weight_kg,workout_date,created_at&order=created_at.desc&limit=12");
      return json({history:rows||[]});
    }
    if(action==="history"){
      const sessions=await rpc("sasha_up_miniapp_history",{p_user_id:userId});
      return json({sessions:sessions||[]});
    }
    if(action==="programs"){
      const [publishedPrograms,orders]=await Promise.all([
        db("programs?is_published=eq.true&select=id,slug,title,description,price,currency,created_at&order=created_at.asc"),
        db("orders?user_id=eq."+userId+"&status=eq.paid&archived_at=is.null&select=program_id")
      ]);
      const ownedIds=[...new Set((orders||[]).map((x:any)=>String(x.program_id)).filter((id:string)=>/^[0-9a-f-]{36}$/i.test(id)))];
      const ownedPrograms=ownedIds.length
        ?await db("programs?id=in.("+ownedIds.join(",")+")&select=id,slug,title,description,price,currency,created_at")
        :[];
      const owned=new Set(ownedIds);
      const merged=new Map<string,any>();
      for(const program of [...(publishedPrograms||[]),...(ownedPrograms||[])])merged.set(program.id,program);
      const programs=[...merged.values()].sort((a:any,b:any)=>String(a.created_at||"").localeCompare(String(b.created_at||"")));
      return json({programs:programs.map((p:any)=>({...p,owned:owned.has(p.id)}))});
    }
    if(action==="program_detail"){
      const slug=String(input.slug||"");
      if(!/^[a-z0-9-]{1,60}$/.test(slug))throw new Error("Некорректная программа.");
      const found=await db("programs?slug=eq."+slug+"&select=id,slug,title,description,price,currency,is_published&limit=1");
      const program=found?.[0];
      if(!program)throw new Error("Программа не найдена.");
      const orders=await db("orders?user_id=eq."+userId+"&program_id=eq."+program.id+"&status=eq.paid&archived_at=is.null&select=id&limit=1");
      const owned=!!orders?.length;
      if(!program.is_published&&!owned)throw new Error("Программа недоступна.");
      if(!owned)return json({program,owned:false,content:null});
      const rows=await db("program_content?program_id=eq."+program.id+"&select=content&limit=1");
      return json({program,owned:true,content:rows?.[0]?.content||{}});
    }
    if(action==="save_profile"){
      const allowed=["goal","experience","training_place","preferred_days","notes"];
      const profileInput = input.profile && typeof input.profile === "object" && !Array.isArray(input.profile)
        ? input.profile as Record<string, unknown> : {};
      const record:Record<string,unknown>={user_id:userId,updated_at:new Date().toISOString()};
      for(const field of allowed){
        const value=String(profileInput[field]||"").trim();
        if(value.length>(field==="notes"?1000:120))throw new Error("Слишком длинное значение в поле "+field);
        record[field]=value||null;
      }
      await db("sasha_up_member_profiles?on_conflict=user_id","POST",record,"resolution=merge-duplicates,return=minimal");
      return json({ok:true,profile:record});
    }
    if(action==="save_measurement"){
      const weight=Number(input.weight_kg),height=input.height_cm===""||input.height_cm===null||input.height_cm===undefined?null:Number(input.height_cm),operationId=String(input.client_operation_id||"");
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId))throw new Error("Не удалось подтвердить запрос замера. Повтори сохранение.");
      if(!Number.isFinite(weight)||weight<25||weight>350)throw new Error("Укажи вес от 25 до 350 кг.");
      if(height!==null&&(!Number.isFinite(height)||height<100||height>250))throw new Error("Рост должен быть от 100 до 250 см.");
      try{
        const history=await rpc("sasha_up_miniapp_append_measurement",{p_user_id:userId,p_weight_kg:weight,p_height_cm:height,p_client_operation_id:operationId});
        return json({ok:true,measurements:Array.isArray(history)?history:[]});
      }catch(error){
        const message=error instanceof Error?error.message:String(error);
        if(!/Database error 404:.*(PGRST202|Could not find the function|schema cache)|function .* does not exist/i.test(message))throw error;
        // Compatibility path until the atomic RPC migration is installed.
        // Re-read immediately before the upsert so we don't overwrite measurements
        // that the website or another Mini App request saved after an older read.
        const rows=await db("workout_progress?user_id=eq."+userId+"&select=progress_data");
        const progress=rows?.[0]?.progress_data&&typeof rows[0].progress_data==="object"?rows[0].progress_data:{};
        const history=Array.isArray(progress.sashaUpMeasurements)?[...progress.sashaUpMeasurements]:[];
        const entry={date:new Date().toISOString().slice(0,10),weight_kg:Math.round(weight*10)/10,height_cm:height===null?null:Math.round(height*10)/10};
        history.push(entry);
        const next={...progress,sashaUpMeasurements:history.slice(-100),updatedAt:new Date().toISOString()};
        await db("workout_progress?on_conflict=user_id","POST",{user_id:userId,progress_data:next,updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=minimal");
        return json({ok:true,measurements:next.sashaUpMeasurements,atomic_sync:false});
      }
    }
    if(action==="get_notifications"){
      const rows=await db("sasha_up_notification_preferences?user_id=eq."+userId+"&select=training,achievements,habits,messages,quiet_hours_start,quiet_hours_end,timezone");
      return json({settings:rows?.[0]||{training:true,achievements:true,habits:true,messages:true}});
    }
    if(action==="save_notifications"){
      const s = input.settings && typeof input.settings === "object" && !Array.isArray(input.settings)
        ? input.settings as Record<string, unknown> : {};
      const record={user_id:userId,training:s.training!==false,achievements:s.achievements!==false,habits:s.habits!==false,messages:s.messages!==false,updated_at:new Date().toISOString()};
      await db("sasha_up_notification_preferences?on_conflict=user_id","POST",record,"resolution=merge-duplicates,return=minimal");
      return json({ok:true});
    }
    return json({error:"Unknown action"},400);
  }catch(error){
    console.error("Mini App API:",error);
    const message=error instanceof Error?error.message:"Unexpected server error";
    const status=/Сначала свяжи/.test(message)?403:/Telegram|signature|authorization|expired|auth_date/i.test(message)?401:/Database error|database key/i.test(message)?500:400;
    return json({error:status===500?"Внутренняя ошибка сервера. Попробуй позже.":message},status);
  }
});
