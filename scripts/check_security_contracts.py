#!/usr/bin/env python3
"""Static security contracts for critical account, order, and training-data flows."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
failures = 0


def read(path: str) -> str:
    global failures
    target = ROOT / path
    if not target.is_file():
        print(f"ERROR: required security-contract file is missing: {path}")
        failures += 1
        return ""
    return target.read_text(encoding="utf-8")


def require(source: str, fragment: str, label: str) -> None:
    global failures
    if fragment not in source:
        print(f"ERROR: {label}: required guard or behavior is missing.")
        failures += 1


def require_order(source: str, fragments: list[str], label: str) -> None:
    global failures
    positions = [source.find(fragment) for fragment in fragments]
    if any(position < 0 for position in positions) or positions != sorted(positions):
        print(f"ERROR: {label}: required operations are missing or out of order.")
        failures += 1


app = read("index.html")
sw = read("sw.js")
require(app, 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0', "Supabase browser SDK version is pinned")

# Offline navigation may use the app shell, but missing assets must never receive HTML.
if not re.search(r'const CACHE_NAME = "sasha-form-shell-v\d+";', sw):
    print("ERROR: offline shell cache version is missing or invalid.")
    failures += 1
require(sw, 'if (event.request.mode === "navigate") return cache.match(APP_SCOPE.href);', "offline app-shell fallback is navigation-only")
require(sw, "return Response.error();", "uncached offline assets fail without receiving HTML")

admin_sql = read("supabase/admin-program-editor.sql")
security_sql = read("supabase/security-hardening.sql")
performance_sql = read("supabase/performance-hardening.sql")
rls_consolidation_sql = read("supabase/rls-policy-consolidation.sql")
purchased_access_sql = read("supabase/purchased-program-access.sql")
diary_sql = read("supabase/workout-diary.sql")
progress_sql = read("supabase/workout-progress-sync.sql")
nutrition_sql = read("supabase/nutrition-sync.sql")
order_idempotency_sql = read("supabase/migrations/20261209145554_prevent_duplicate_active_orders.sql")
order_state_sql = read("supabase/migrations/20261209151147_guard_order_payment_state.sql")
public_table_privileges_sql = read("supabase/migrations/20261209161556_revoke_rls_bypass_table_privileges.sql")
order_trigger_search_path_sql = read("supabase/migrations/20261209164659_harden_order_trigger_search_path.sql")
historical_migrations = [
    read("supabase/migrations/20261209134853_harden_admin_role_checks_and_rpcs.sql"),
    read("supabase/migrations/20261209135024_optimize_owner_rls_and_order_indexes.sql"),
    read("supabase/migrations/20261209135142_consolidate_permissive_rls_policies.sql"),
    read("supabase/migrations/20261209135654_preserve_access_to_purchased_unpublished_programs.sql"),
]
for migration, label in zip(
    historical_migrations,
    [
        "admin hardening migration archive",
        "owner RLS and index migration archive",
        "RLS policy consolidation migration archive",
        "purchased unpublished program access migration archive",
    ],
):
    require(migration, "begin;", label + " is not empty")

# Authentication actions must recover from rejected network requests and restore controls.
require(app, 'minlength="8" placeholder="Не менее 8 символов"', "browser password minimum matches Supabase policy")
require(app, "password.length<8", "sign-up and recovery enforce the eight-character minimum")
require(app, "не короче 8 символов", "password guidance states the eight-character minimum")
for fragment, label in [
    ('console.warn("Password recovery request:",error);', "password recovery network failure"),
    ('console.warn("Password update:",error);', "password update network failure"),
    ('console.warn("Sign in:",error);', "sign-in network failure"),
    ('console.warn("Sign up:",error);', "sign-up network failure"),
    ('console.warn("Sign out:",error);', "sign-out network failure"),
]:
    require(app, fragment, label)
require(app, "finally{forgotPasswordBtn.disabled=false;}", "password recovery button restored")
require(app, "finally{signInBtn.disabled=false;}", "sign-in button restored")
require(app, "finally{signUpBtn.disabled=false;}", "sign-up button restored")
require(app, "finally{signOutBtn.disabled=false;}", "sign-out button restored")
require(app, "finally{saveNewPasswordBtn.disabled=false;saveNewPasswordBtn.textContent=\"Сохранить новый пароль\";}", "password update button restored")

# Authentication entry points and account-state propagation.
for fragment, label in [
    ('signInWithPassword({email,password})', "password sign-in"),
    ('auth.signUp({email,password})', "account registration"),
    ('auth.signOut()', "sign-out"),
    ('resetPasswordForEmail(email,{redirectTo:recoveryRedirect})', "password recovery request with an explicit redirect"),
    ('const recoveryRedirect=new URL("./",window.location.href).toString();', "password recovery redirect stays inside the GitHub Pages app scope"),
    ('auth.updateUser({password})', "password recovery completion"),
]:
    require(app, fragment, label)

auth_state = app[app.find("function showAuthState(session)"):app.find("function showAuthState(session)") + 2400]
auth_listener_start = app.find("formSupabase.auth.onAuthStateChange((event,session)=>{")
auth_listener_end = app.find("\n});", auth_listener_start)
auth_listener = app[auth_listener_start:auth_listener_end] if auth_listener_start >= 0 and auth_listener_end > auth_listener_start else ""
require(auth_listener, 'if(event==="TOKEN_REFRESHED"||event==="INITIAL_SESSION")return;', "routine auth events do not reload account data")
require(auth_listener, "setTimeout(()=>{", "auth side effects run after auth callback returns")
require(auth_listener, 'if(event==="PASSWORD_RECOVERY")', "password recovery event remains handled")

# Opening a program must distinguish an unauthenticated visitor from an auth-service failure.
program_open_start = app.find("async function showProgram(id,ownedOrderId=null){")
program_open_end = app.find(" let contentRow,contentError;", program_open_start)
program_open_auth = app[program_open_start:program_open_end] if program_open_start >= 0 and program_open_end > program_open_start else ""
require_order(
    program_open_auth,
    ["const userError=errorUser;", "if(userError){", "if(!userResult.user){", "rememberPendingProgram(id);"],
    "program opening distinguishes auth errors from signed-out visitors",
)
require(program_open_auth, "Похоже, сейчас нет связи с сервисом авторизации.", "program auth error explains retry instead of requesting sign-in")
for fragment, label in [
    ("authStateInitialized&&authStateUserId!==nextUserId", "close paid-content modal after account change"),
    ("closeModal()", "clear modal on account change"),
]:
    require(auth_state, fragment, label)

for fragment, label in [
    ("setWorkoutDiaryUser(user)", "diary account isolation"),
    ("setWorkoutProgressUser(user)", "progress account isolation"),
    ("setNutritionUser(user)", "nutrition account isolation"),
    ("checkFormAdmin(user)", "admin role refresh"),
    ("loadCustomerOrders(user)", "customer order refresh"),
]:
    require(auth_state, fragment, label)

# Customer order history must always be scoped to the current account and ignore stale async responses.
require(app, 'rejected:"Отклонён"', "customer order rejected status label")
require(app, "let customerOrdersLoadVersion=0;", "customer order request version")
require(app, "const loadVersion=++customerOrdersLoadVersion;", "customer order request sequence")
require(app, "if(loadVersion!==customerOrdersLoadVersion)return;", "stale customer order response guard")
# Customer order history must always be scoped to the current account.
require(app, '.from("orders").select("id,program_id,amount,currency,status,created_at,confirmed_at").eq("user_id",user.id)', "customer order ownership filter")


# Account data export must remain owner-scoped and verify the session before creating a file.
for fragment, label in [
    ('getElementById("exportAccountDataBtn").addEventListener("click",async()=>{', "account data export action is wired"),
    ('getElementById("exportAccountDataBtn").addEventListener("click",async()=>{', "single account export action is wired"),
    ('formSupabase.from("orders").select("id,program_id,amount,currency,status,created_at,confirmed_at,archived_at").eq("user_id",user.id)', "account export orders are owner-scoped"),
    ('formSupabase.from("workout_logs").select("id,program_name,exercise,sets,reps,weight_kg,workout_date,notes,created_at,session_id,set_number,workout_session_id").eq("user_id",user.id)', "account export diary is owner-scoped"),
    ('formSupabase.from("workout_progress").select("progress_data,updated_at").eq("user_id",user.id)', "account export progress is owner-scoped"),
    ('formSupabase.from("nutrition_data").select("nutrition_data,updated_at").eq("user_id",user.id)', "account export nutrition is owner-scoped"),
    ("range(offset,offset+499)", "account export paginates the full workout diary"),
    ("range(orderOffset,orderOffset+499)", "account export paginates all account orders"),
    ('.from("orders").select("id").eq("user_id",user.id).order("created_at",{ascending:false}).order("id",{ascending:false}).range(orderOffset,orderOffset)', "account export probes beyond the exact order limit"),
    ('.from("workout_logs").select("id").eq("user_id",user.id).order("workout_date",{ascending:false}).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset)', "account export probes beyond the exact diary limit"),
    ("orders,\n   workout_diary:diary", "account export includes all paginated orders"),
    ("authStateUserId!==user.id", "account export verifies the active user"),
    ("new Blob([JSON.stringify(exportData,null,2)]", "account export creates a JSON download"),
    ('localStorage.getItem(progressOwnerKey)===user.id', "account export includes local progress only for its owner"),
    ('localStorage.getItem(nutritionOwnerKey)===user.id', "account export includes local nutrition only for its owner"),
]:
    require(app, fragment, label)


if app.count('getElementById("exportAccountDataBtn").addEventListener') != 1:
    print("ERROR: account export button must have exactly one click handler.")
    failures += 1
require(app, "const verified=await formSupabase.auth.getUser();", "account export re-verifies session before creating file")
require(app, 'reportRows=await fetchOwnedRowsForExport("workout_logs"', "training report retains paginated diary export helper")
require(app, "if(verified.error||!verified.data.user||verified.data.user.id!==user.id||authStateUserId!==user.id)", "account export rejects account changes during collection")

# Admin program editor reads must handle rejected requests and retain session/program guards.
require(app, 'console.warn("Admin program list:",error);', "admin program list network failure")
require(app, 'console.warn("Admin program content:",error);', "admin program content network failure")
require(app, "Не удалось загрузить программы из-за ошибки соединения.", "admin program list recovery message")
require(app, "Не удалось загрузить содержание из-за ошибки соединения.", "admin program content recovery message")

# Admin role checks must recover from rejected network requests without exposing the admin panel.
admin_check_start = app.find("async function checkFormAdmin(user){")
admin_check_end = app.find("function escapeAdminText", admin_check_start)
admin_check = app[admin_check_start:admin_check_end] if admin_check_start >= 0 and admin_check_end > admin_check_start else ""
require(admin_check, "try{", "admin role lookup catches rejected network requests")
require(admin_check, 'console.warn("Admin check:",requestError);', "admin role lookup logs network failures")
require(admin_check, "panel.hidden=true;", "admin panel remains hidden after role lookup failure")

# Admin lists and editor content must ignore stale responses after account/program changes.
require(app, "let adminCheckVersion=0,adminOrdersLoadVersion=0;", "admin order request version")
require(app, "loadVersion=++adminOrdersLoadVersion", "admin order request sequence")
require(app, "if(loadVersion!==adminOrdersLoadVersion||authVersion!==adminCheckVersion||panel.hidden)return;", "stale admin order response guard")
require(app, "if(authVersion!==adminCheckVersion||panel.hidden)return;", "stale admin program-list response guard")
require(app, 'adminProgramContentLoadVersion=0;', "admin editor content request version")
require(app, "const loadVersion=++adminProgramContentLoadVersion;", "admin editor content request sequence")
require(app, "if(loadVersion!==adminProgramContentLoadVersion||authVersion!==adminCheckVersion||panel.hidden||select.value!==programId)return;", "stale admin editor content response guard")

# Checkout and customer order views must recover from rejected network requests.
require(app, 'console.warn("Customer orders load:",error);', "customer orders handles rejected network requests")
require(app, 'console.warn("Program auth check:",error);', "program view handles rejected auth lookup")
require(app, 'console.warn("Program order check:",error);', "program view handles rejected order lookup")
require(app, 'console.warn("Checkout auth check:",error);', "checkout handles rejected auth lookup")
require(app, 'console.warn("Checkout existing order:",error);', "checkout handles rejected duplicate-order lookup")
require(app, 'console.warn("Checkout order creation:",error);', "checkout handles rejected order creation")
require(app, "Обнови личный кабинет перед повтором, чтобы не создать дубликат.", "checkout timeout avoids duplicate order retry")
require(app, 'console.warn("Program content load:",error);', "paid program content handles rejected network request")

# Checkout must stop applying results when the signed-in account changes during order creation.
require(app, "const authVersion=adminCheckVersion;", "checkout session version snapshot")
require(app, "if(authVersion!==adminCheckVersion){btn.disabled=false;btn.textContent=\"Оформить заказ\";status.textContent=\"Сессия аккаунта изменилась. Обнови окно программы перед оформлением.\";return}", "checkout identity response guard")
require(app, "if(authVersion!==adminCheckVersion){btn.disabled=false;btn.textContent=\"Оформить заказ\";status.textContent=\"Сессия аккаунта изменилась. Проверь личный кабинет перед повторной попыткой.\";return}", "checkout existing-order response guard")
require(app, "if(authVersion!==adminCheckVersion){btn.disabled=false;btn.textContent=\"Оформить заказ\";status.textContent=\"Сессия аккаунта изменилась во время оформления. Проверь личный кабинет перед повторной попыткой.\";return}", "checkout insert response guard")

# Order creation: check existing orders for this account, then create a pending order for that same account.
require_order(
    app,
    [
        '.eq("user_id",authData.user.id).eq("program_id",p.dbId)',
        '.in("status",["pending","paid"])',
        '.from("orders").insert({user_id:authData.user.id,program_id:p.dbId,amount:p.price,currency:p.currency,status:"pending"})',
    ],
    "order creation",
)

# Paid program opening must ignore delayed responses after account changes.
show_program_start = app.find("async function showProgram(")
show_program_end = app.find("\nfunction closeModal", show_program_start)
show_program = app[show_program_start:show_program_end] if show_program_start >= 0 and show_program_end > show_program_start else ""
require(show_program, "const authVersion=adminCheckVersion;", "paid-program session version snapshot")
require(show_program, "const requestVersion=++formProgramRequest;", "latest program opening version")
require(show_program, 'if(requestVersion!==formProgramRequest||!modal.classList.contains("open"))return false;', "closed or superseded program cannot render")
require(show_program, "if(authVersion===adminCheckVersion)return true;", "program request checks unchanged auth session")
require(app, "function closeModal(){\n formProgramRequest++;", "closing program invalidates in-flight opening")
require_order(show_program, ["Загружаем программу…", "openFormModal();", "const sessionResult=await formSupabase.auth.getSession();", "if(!currentProgramRequest())return;"], "program opens a cancellable loading dialog before auth")
require_order(
    show_program,
    [
        "const result=await formSupabase.auth.getUser();userResult=result.data;errorUser=result.error;",
        "const userError=errorUser;\n if(!currentProgramRequest())return;",
        "await paidOrderQuery.eq(",
        "paidOrder=result.data;paidOrderError=result.error;\n }catch(error){",
        "if(!currentProgramRequest())return;\n if(paidOrderError){",
        '.from("program_content").select("content")',
        "contentRow=result.data;contentError=result.error;}",
        "if(!currentProgramRequest())return;\n if(contentError||!contentRow||!contentRow.content){",
    ],
    "paid-program stale response guards",
)

# Paid content lookup must be scoped by owner and program and require paid status before content fetch.
require(app, '.from("orders").select("id,status,program_id").eq("user_id",userResult.user.id)', "paid-program ownership filter")
require(app, '.eq("status","paid").eq("program_id",p.dbId)', "paid-program status and program filter")
require_order(
    app,
    [
        'if(accessProblem)',
        '.from("program_content").select("content").eq("program_id",p.dbId).single()',
    ],
    "paid content gate",
)

# Admin payment confirmation must recover safely from network failures and reconcile uncertain writes.
require(app, 'console.warn("Admin orders load:",error);', "admin order list network failure")
require(app, 'console.warn("Admin payment auth check:",error);', "admin payment auth lookup network failure")
require(app, 'console.warn("Admin payment update:",requestError);', "admin payment update network failure")
require(app, "Обновляю список заказов для проверки статуса.", "admin payment update timeout triggers reconciliation")
require(app, 'button.disabled=true;button.textContent="Проверяем статус…";', "admin payment uncertain result locks repeat action until refresh")

# Admin payment confirmation is guarded in UI and the database function checks admin identity.
require(app, "const authVersion=adminCheckVersion;", "admin order mutation session version")
require(app, "if(authVersion!==adminCheckVersion||panel.hidden||authError||!authData.user)", "admin order mutation pre-write session guard");
require(app, 'if(authVersion===adminCheckVersion&&!panel.hidden){status.textContent="Сессия администратора завершилась. Войди снова."', "admin payment session failure guard uses the captured session version")
require(app, '.update({status:"paid",confirmed_at:new Date().toISOString(),confirmed_by:authData.user.id}).eq("id",orderId).eq("status","pending")', "admin pending-order transition")
require(app, "if(authVersion!==adminCheckVersion||panel.hidden)return;", "stale admin order mutation response guard")
require(app, "const authVersion=adminCheckVersion,panel=document.getElementById(\"adminPanel\"),programId=select.value;", "admin program save session snapshot")
require(app, "if(authVersion!==adminCheckVersion||panel.hidden||select.value!==programId)return;", "stale admin program save response guard")
require(admin_sql, "auth.uid() is null or not public.is_form_admin()", "admin RPC role guard")
require(admin_sql, "language plpgsql security invoker set search_path = ''", "admin RPCs use caller privileges")
require(security_sql, 'create policy "users read own role"', "own-role read policy")
require(security_sql, "using ((select auth.uid()) = user_id)", "own-role row boundary")
require(security_sql, "using (is_published = true)", "public catalog policy avoids admin helper")
require(security_sql, "security invoker", "role helper and admin RPCs do not bypass RLS")
require(security_sql, "revoke all on function public.is_form_admin() from public, anon", "admin helper not executable by anon")
require(security_sql, "grant execute on function public.is_form_admin() to authenticated", "admin helper authenticated grant")
require(security_sql, "alter function public.admin_get_program_content(uuid) security invoker", "admin read RPC invoker")
require(security_sql, "alter function public.admin_save_program_content(uuid, jsonb) security invoker", "admin write RPC invoker")
require(security_sql, "alter table public.orders alter column status set default 'pending'", "orders pending default")
for fragment, label in [
    ('using ((select auth.uid()) = user_id)', "RLS owner checks use cached auth uid"),
    ('orders_user_program_status_idx', "order ownership and paid status index"),
    ('orders_user_created_idx', "customer order history index"),
    ('orders_program_id_idx', "program foreign-key index"),
    ('orders_confirmed_by_idx', "admin confirmer foreign-key index"),
]:
    require(performance_sql, fragment, label)
require(admin_sql, "revoke all on function public.admin_get_program_content(uuid) from public, anon", "admin read RPC anon revoke")
for fragment, label in [
    ('create policy "users and admins read orders"', "single owner/admin orders read policy"),
    ('create policy "admins and paid users read program content"', "single paid/admin program content read policy"),
    ('create policy "published programs visible to guests"', "public catalog guest policy"),
    ('create policy "published programs and admin programs visible"', "admin draft visibility policy"),
    ('create policy "admins update orders"', "admin order update remains explicit"),
]:
    require(rls_consolidation_sql, fragment, label)
require(admin_sql, "revoke all on function public.admin_save_program_content(uuid, jsonb) from public, anon", "admin write RPC anon revoke")
require(admin_sql, "grant execute on function public.admin_get_program_content(uuid) to authenticated", "admin read RPC authenticated grant")
require(admin_sql, "grant execute on function public.admin_save_program_content(uuid, jsonb) to authenticated", "admin write RPC authenticated grant")

# Personal-data export must fetch only the current account's rows and reject stale account sessions.
require(app, 'async function fetchOwnedRowsForExport(table,columns,owner,orderColumn){', "account export pagination helper")
require(app, '.eq("user_id",owner).order(orderColumn,{ascending:false}).order("id",{ascending:false}).range(offset,offset+pageSize-1)', "account export owner-filtered stable pagination")
require(app, '.range(offset,offset);', "account export exact-limit overflow probe")
require(app, 'if(overflow&&overflow.length)throw new Error("Слишком много записей для одного экспорта. Напиши владельцу сайта.");', "account export rejects only data beyond exact limit")
require(app, 'formSupabase.from("workout_progress").select("progress_data,updated_at").eq("user_id",owner).maybeSingle()', "account export owner-filtered workout progress")
require(app, 'formSupabase.from("nutrition_data").select("nutrition_data,updated_at").eq("user_id",owner).maybeSingle()', "account export owner-filtered nutrition")
require(app, 'if(verified.error||!verified.data.user||verified.data.user.id!==user.id||authStateUserId!==user.id)', "account export stale session guard")
require(app, 'document.getElementById("exportAccountDataBtn").hidden=!user;', "account export button only visible when signed in")
require(app, 'format:"SASHA ROMANOV × FORM account data export"', "account export format identifier")

# Dynamic database/admin content must be HTML-escaped before reaching innerHTML.
require(app, 'function escapeAdminText(value){', "shared HTML escaping helper")
require(app, '.replace(/[&<>"\']/', "HTML escaping covers markup delimiters")
require(app, "escapeAdminText(p.title||\"Программа\")", "customer order program title escaping")
require(app, "escapeAdminText(o.amount)+' '+escapeAdminText(o.currency)", "customer order amount and currency escaping")
require(app, "escapeAdminText(statusText)", "customer order status escaping")
require(app, "escapeAdminText(p.slug)", "customer order program action attribute escaping")
require(app, "escapeAdminText(exercise.name)", "admin workout editor exercise-name escaping")
require(app, "escapeAdminText(exercise.target)", "admin workout editor prescription escaping")
require(app, "escapeAdminText(tag||\"Метка программы не заполнена\")", "admin preview tag escaping")
require(app, "bullets.map(x=>'<li>'+escapeAdminText(x)", "admin preview bullet escaping")
require(app, "escapeAdminText(week[1]||\"Содержание пока не заполнено.\")", "admin preview week content escaping")
require(app, "escapeAdminText(guide.instructions)", "exercise guide instructions escaping")
require(app, "escapeAdminText(note)", "workout diary note escaping")
require(app, "escapeAdminText(row.id)", "workout diary delete attribute escaping")
require(app, "escapeAdminText(item.text)", "admin quality issue text escaping")

# Workout diary mutations must not update a different account's UI after an account switch.
require(app, "diaryMutationVersion=0,activeWorkoutSession=null,activeWorkoutSessionRestored=false;", "diary mutation request version")
require(app, "const owner=diaryUserId,mutationVersion=diaryMutationVersion;", "diary mutation owner/version snapshot")
require(app, "if(owner!==diaryUserId||mutationVersion!==diaryMutationVersion)return;", "stale diary mutation response guard")
require(app, "diaryMutationVersion++;diaryUserId=user.id;", "diary mutation invalidation on account switch")
require(app, "workoutDiaryRows=[];workoutDiaryHasMore=false;workoutDiaryLoadingMore=false;renderWorkoutCalendar();renderWorkoutDiary();", "clear previous account diary before loading next account")
require(app, "function resetWorkoutDiaryForm(){", "diary draft reset helper")
require(app, "resetWorkoutDiaryForm();activeWorkoutSession=null;activeWorkoutSessionRestored=false;renderWorkoutSessionPanel();diaryUserId=null;", "clear diary draft on sign-out")
require(app, "renderWorkoutDiary();resetWorkoutDiaryForm();", "clear diary draft on account switch")
require(app, "saveButton.disabled=false;saveButton.textContent=\"Сохранить упражнение\";", "diary form reset on account switch")
require(app, '.eq("id",button.dataset.deleteDiary).eq("user_id",owner)', "diary delete captured-owner filter")

# Workout diary history is paginated without hiding or deleting older records.
require(app, 'id="diaryLoadMore"', "workout diary load-more control")
require(app, "workoutDiaryHasMore=workoutDiaryRows.length===100", "diary detects another page")
require(app, 'function loadMoreWorkoutDiary(){', "diary older-record pagination handler")
require(app, '.range(offset,offset+99)', "diary loads older rows in bounded pages")
require(app, 'document.getElementById("diaryLoadMore").addEventListener("click",loadMoreWorkoutDiary)', "diary load-more action is wired")
require(app, 'if(owner!==diaryUserId||loadVersion!==workoutDiaryLoadVersion)return;', "diary pagination ignores stale account responses")
# Workout diary network failures must restore controls and preserve form data.
require(app, 'console.warn("Workout diary load:",error);', "diary load handles rejected network requests")
require(app, 'console.warn("Workout diary set insert:",error);', "diary insert handles rejected network requests")
require(app, 'console.warn("Workout diary delete:",error);', "diary delete handles rejected network requests")
require(app, "обнови дневник перед повторной отправкой, чтобы исключить дубликаты.", "diary form values preserved and duplicate risk explained")
require(app, "Обнови дневник перед повторной попыткой.", "diary delete failure requests state refresh")

# Workout diary: client ownership fields are backed by RLS owner checks.
require(app, '.from("workout_logs").insert(payload)', "diary insert")
require(app, '.eq("id",button.dataset.deleteDiary).eq("user_id",owner)', "diary delete owner filter")
for fragment, label in [
    ('alter table public.workout_logs enable row level security', "diary RLS enabled"),
    ('using (auth.uid() = user_id)', "diary select/delete owner policy"),
    ('with check (auth.uid() = user_id)', "diary insert owner policy"),
    ('grant select, insert, delete on public.workout_logs to authenticated', "diary authenticated grants"),
]:
    require(diary_sql, fragment, label)


# Account sync reads must handle rejected requests without leaking another account's local cache.
require(app, 'console.warn("Nutrition sync load:",error);return;', "nutrition cloud read network failure recovery")
require(app, 'console.warn("Workout progress load:",error);return;', "workout progress cloud read network failure recovery")
require(app, "if(localOwner!==owner)return;\n  builderHistory=local.history", "nutrition restores only the matching account cache")
require(app, "restoreLocalNutrition();", "nutrition restores local data for thrown and returned cloud errors")
require(app, "if(localOwner&&localOwner!==owner)return;\n  progressData=localSnapshot", "progress restores only legacy or matching account cache")
require(app, "restoreLocalProgress();", "progress restores local data for thrown and returned cloud errors")
require(app, "Доступна только сохранённая копия этого аккаунта на устройстве.", "progress offline fallback is explicit")

# Nutrition, progress, and diary requests must not apply results after account changes or newer loads.
require(app, "nutritionSyncRequestVersion=0,", "nutrition request version")
require(app, "const loadVersion=++nutritionSyncRequestVersion;", "nutrition request sequence")
require(app, "if(owner!==nutritionSyncUserId||loadVersion!==nutritionSyncRequestVersion)return;", "stale nutrition response guard")
require(app, "progressSyncRequestVersion=0;", "progress request version")
require(app, "const loadVersion=++progressSyncRequestVersion;", "progress request sequence")
require(app, "if(progressSyncUserId!==owner||loadVersion!==progressSyncRequestVersion)return;", "stale progress response guard")
require(app, "workoutDiaryLoadVersion=0,diaryMutationVersion=0,activeWorkoutSession=null,activeWorkoutSessionRestored=false;", "diary request and mutation versions")
require(app, "const loadVersion=++workoutDiaryLoadVersion;", "diary request sequence")
require(app, "if(owner!==diaryUserId||loadVersion!==workoutDiaryLoadVersion)return;", "stale diary response guard")

# Account data uploads are serialized so an older in-flight write cannot finish after a newer snapshot.
require(app, "progressUploadQueue.catch(()=>{}).then(async()=>{", "serialized workout progress uploads")
require(app, "nutritionUploadQueue.catch(()=>{}).then(async()=>{", "serialized nutrition uploads")
require(app, "progressUploadQueue=task;", "workout progress upload queue advances")
require(app, "nutritionUploadQueue=task;", "nutrition upload queue advances")
require(app, "const snapshot=JSON.parse(JSON.stringify(progressData));", "progress snapshot captured inside serialized upload")
require(app, "const local=readNutritionSnapshot();", "nutrition snapshot captured inside serialized upload")

# Reconnect retries re-run the existing owner-scoped cloud/local timestamp reconciliation.
require(app, "async function retryAccountSyncAfterReconnect(){", "account sync reconnect retry handler")
require(app, 'window.addEventListener("online",()=>{retryAccountSyncAfterReconnect();});', "account sync retries after network reconnect")
require(app, "if(accountReconnectSyncInFlight||!navigator.onLine)return;", "reconnect sync is online-only and deduplicated")
require(app, "if(error||!user||authStateUserId!==user.id||progressSyncUserId!==user.id||nutritionSyncUserId!==user.id)return;", "reconnect sync verifies current account identity")
require(app, "setWorkoutProgressUser(user,true),setNutritionUser(user,true)", "reconnect sync forces safe timestamp reconciliation")
require(app, "async function setNutritionUser(user,force=false){", "nutrition supports explicit safe reconciliation")
require(app, "if(nutritionSyncUserId===owner&&!force)return;", "nutrition skips redundant ordinary reloads")
require(app, "async function setWorkoutProgressUser(user,force=false){", "progress supports explicit safe reconciliation")
require(app, "if(progressSyncUserId===owner&&!force)return;", "progress skips redundant ordinary reloads")

# Sync conflict resolution must prefer the newest account-owned snapshot and refresh server timestamps.
require(app, 'const localTime=Date.parse(localSnapshot.updatedAt||"")||0,remoteTime=Date.parse(data.updated_at||"")||0;', "progress compares local and server timestamps")
require(app, "if(localTime>remoteTime){progressData=localSnapshot;shouldUpload=true;}else progressData=remote;", "progress does not replace newer cloud data with an older local copy")
require(app, "localUpdated>(Date.parse(remote.updatedAt||data.updated_at||\"\")||0)", "nutrition compares local and server timestamps")
require(app, "snapshot=local;shouldUpload=true;", "nutrition uploads local data only when its timestamp is newer")
require(app, "snapshot={profile:remote.profile||null,history:remote.history||{}};", "nutrition uses cloud snapshot when it is newer")
require(app, "snapshot.updatedAt=new Date().toISOString();", "progress stamps merged/newer local snapshot before upload")
require(app, "updatedAt:new Date().toISOString()", "nutrition stamps uploaded snapshot")
require(app, "if(progressSyncTimer){clearTimeout(progressSyncTimer);progressSyncTimer=null;}", "progress cancels delayed upload on account switch")
require(app, "if(nutritionSyncTimer){clearTimeout(nutritionSyncTimer);nutritionSyncTimer=null;}", "nutrition cancels delayed upload on account switch")
require(progress_sql, "before update on public.workout_progress", "progress server timestamp trigger")
require(progress_sql, "new.updated_at = now();", "progress timestamp is generated by database")
require(nutrition_sql, "before update on public.nutrition_data", "nutrition server timestamp trigger")
require(nutrition_sql, "new.updated_at = now();", "nutrition timestamp is generated by database")

# Nutrition records are protected by owner-only RLS just like workout diary and progress.
for fragment, label in [
    ("alter table public.nutrition_data enable row level security", "nutrition RLS enabled"),
    ("using ((select auth.uid()) = user_id)", "nutrition select/update owner policy"),
    ("with check ((select auth.uid()) = user_id)", "nutrition insert/update owner policy"),
    ("revoke all on table public.nutrition_data from public, anon", "nutrition public/anon revoke"),
    ("grant select, insert, update on table public.nutrition_data to authenticated", "nutrition authenticated grants"),
    ("revoke all on function public.set_nutrition_data_updated_at() from public, anon, authenticated", "nutrition trigger function execute revoke"),
]:
    require(nutrition_sql, fragment, label)

# Guest edits must never overwrite a signed-in account's local offline cache.
require(app, 'function progressAccountStorageKey(owner){return progressKey+":account:"+owner;}', "per-account workout progress cache key")
require(app, 'localStorage.setItem(progressOwnerKey,"guest")', "mark workout progress cache as guest on logout")
require(app, 'localStorage.setItem(progressAccountStorageKey(owner),serialized)', "persist workout progress in owner cache")
require(app, "if(!localOwner)localSnapshot.sessionChecks={...readLegacySessionChecks(),...(localSnapshot.sessionChecks||{})};", "legacy progress import only without an account owner")
require(app, 'function nutritionAccountStorageKey(owner){return "sashaFormNutritionAccountV1:"+owner;}', "per-account nutrition cache key")
require(app, "cacheNutritionSnapshotForOwner(previousOwner,snapshot);", "preserve nutrition cache on logout")
require(app, 'localStorage.setItem(nutritionOwnerKey,"guest")', "mark nutrition cache as guest on logout")
require(app, "const accountCache=readNutritionAccountSnapshot(owner);", "restore account-specific nutrition cache")

# Per-session set completion keys must be scoped to the signed-in account; legacy keys are read only from that account's cloud snapshot.
require(app, 'sessionStorageKey="form-session-progress-v2:"+String(progressSyncUserId||"guest")+":"+String(p.id)+":"+wi+":"+String(daySelect.value);', "account-scoped exercise set progress key")
require(app, 'const legacySessionStorageKey="form-session-progress-v1:"+String(p.id)+":"+wi+":"+String(daySelect.value);', "legacy session progress migration key")
require(app, "const scopedSaved=progressData.sessionChecks&&progressData.sessionChecks[sessionStorageKey];", "scoped session progress read")
require(app, "const legacySaved=progressData.sessionChecks&&progressData.sessionChecks[legacySessionStorageKey];", "account-owned legacy session progress migration")

# Cloud progress: owner-only policies, bounded payload, no anonymous/public access.
require(app, '.from("workout_progress").upsert({user_id:owner,progress_data:safeSnapshot},{onConflict:"user_id"})', "progress upsert owner key with preserved server measurements")
for fragment, label in [
    ('alter table public.workout_progress enable row level security', "progress RLS enabled"),
    ('using (auth.uid() = user_id)', "progress select/update owner policy"),
    ('with check (auth.uid() = user_id)', "progress insert/update owner policy"),
    ('octet_length(progress_data::text) <= 200000', "progress payload size limit"),
    ('revoke all on public.workout_progress from public, anon', "progress public/anon revoke"),
    ('grant select, insert, update on public.workout_progress to authenticated', "progress authenticated grants"),
]:
    require(progress_sql, fragment, label)

# Existing buyers must retain access to unpublished program metadata without exposing drafts to others.
require(app, "let data=[],programsLoadVersion=0;", "program catalog request version")
require(app, "data.filter(p=>p.is_published).map(p=>", "public catalog hides unpublished programs")
require(app, 'result=await formSupabase.from("programs").select("id,slug,title,description,price,currency,is_published").order("created_at").abortSignal(controller.signal);', "program loader uses bounded requests and RLS rather than a published-only client filter")
require(app, "const timeout=window.setTimeout(()=>controller.abort(),12000);", "program catalog request timeout")
require(app, "if(attempt===0)await new Promise(resolve=>window.setTimeout(resolve,700));", "program catalog transient failure retry")
require(app, "id=\"retryPrograms\"", "program catalog exposes a manual retry action")
require(app, "let programsLoadPending=null;", "program catalog tracks its current request")
require(app, "if(programsLoadPending)await programsLoadPending;else await loadPrograms();", "recommendation retry reloads a failed catalog or joins a pending load")
require(app, 'if(request!==finderIntent||!result.classList.contains("open")||!finder.getClientRects().length)return;', "stale finder retry cannot open a program after navigation or changed answers")
require(app, "if(accountChanged)loadPrograms()", "program list refreshes when the account changes")
session_restore_start = app.find("formSupabase.auth.getSession().then")
session_restore_end = app.find("formSupabase.auth.onAuthStateChange", session_restore_start)
session_restore = app[session_restore_start:session_restore_end] if session_restore_start >= 0 and session_restore_end > session_restore_start else ""
require_order(
    session_restore,
    ["showAuthState(data.session);", "await loadPrograms();", "await resumePendingProgramAfterAuth()"],
    "restore account-owned program metadata after session hydration",
)
require(app, "data=data.filter(program=>program.is_published);", "clear prior account-only program metadata on account switch")
require(purchased_access_sql, 'create policy "published programs and paid owners visible"', "paid buyers can read purchased unpublished program metadata")
require(purchased_access_sql, "orders.user_id = (select auth.uid())", "unpublished program access is owner-scoped")
require(purchased_access_sql, "orders.program_id = programs.id", "unpublished program access is program-scoped")
require(purchased_access_sql, "orders.status = 'paid'", "unpublished program access requires paid status")
require(purchased_access_sql, "is_published = true", "published programs remain publicly visible")

# Archived test orders are separated from live purchases and admin queue.
require(app, "archived_at", "order archive field is used by the client")
if "archivedOrdersList" in app or "История тестовых заказов" in app:
    fail("Archived test-order history must not be rendered in the site UI.")
require(app, '<section id="adminPanel" hidden>', "admin order panel remains hidden by default")
require(purchased_access_sql, "archived_at is null", "archived orders do not grant program access")

# Training PDF report must fetch the complete owner-scoped diary, not only the UI's first 100 rows.
require(app, "function buildTrainingPrintReport(logRows=workoutDiaryRows){", "training report accepts a complete diary snapshot")
require(app, "const logs=Array.isArray(logRows)?logRows:[];", "training report uses the supplied complete diary")
require(app, 'fetchOwnedRowsForExport("workout_logs","id,program_name,exercise,sets,reps,weight_kg,workout_date,notes,created_at,session_id,set_number,workout_session_id",owner,"workout_date")', "training report loads all owner-scoped diary pages")
require(app, "reportRows=await fetchOwnedRowsForExport(", "training report awaits full diary pagination")
require(app, "if(verifyError||!verifyData.user||verifyData.user.id!==owner||diaryUserId!==owner)", "training report rejects account changes during export")
require(app, "полная загруженная история дневника (до 20 000 записей; при превышении отчёт не создаётся).", "training report states full-history limit")


# Whole-exercise editing keeps every set owner-scoped and restores completed writes if a later set fails.
require(app, 'const rowsToUpdate=editingDiaryRows.slice(),updates=[]', "whole-exercise edit snapshots the selected set group")
require(app, '.update({weight_kg:set.weight,reps:set.reps,notes:index===0?note:null}).eq("id",row.id).eq("user_id",owner).select("id").maybeSingle()', "each set update is scoped to its exact row and owner")
require(app, 'for(let index=updates.length-1;index>=0;index--)', "whole-exercise edit attempts rollback after a partial failure")
require(app, 'if(!diaryUserId||editingDiaryRowId||editingDiaryRows)return;', "ordinary draft saving is paused during either edit mode")

# Saved workout set edits must update one owner-scoped row and never create a second log.
require(app, 'update({weight_kg:sets[0].weight,reps:sets[0].reps,notes:note}).eq("id",rowId).eq("user_id",owner).select("id").maybeSingle()', "saved set edits are scoped to one row and its owner")
require(app, 'if(error||!data)throw error||new Error("Запись не найдена или недоступна.")', "saved set edit requires a confirmed matching row")
require(app, 'if(!diaryUserId||editingDiaryRowId||editingDiaryRows)return;', "editing saved sets or an exercise group does not overwrite the ordinary pending draft")
require(app, 'if(!row||!row.session_id)return;', "legacy grouped records cannot enter single-set edit mode")

# Per-set workout sessions extend diary metadata without weakening owner-only row security.
workout_session_migration = (ROOT / "supabase/migrations/20261212135000_add_workout_set_sessions.sql").read_text(encoding="utf-8")
for fragment, label in [
    ("add column if not exists session_id uuid", "workout session ID migration"),
    ("add column if not exists set_number smallint", "workout set number migration"),
    ("check (set_number is null or set_number between 1 and 30)", "workout set number bounds"),
    ("on public.workout_logs (user_id, session_id, set_number)", "workout session lookup index"),
]:
    require(workout_session_migration, fragment, label)

# Checkout idempotency: the database prevents duplicate active purchases across tabs/retries.
require(order_idempotency_sql, "create unique index if not exists orders_one_active_purchase_per_user_program_idx", "unique active order index")
require(order_idempotency_sql, "on public.orders (user_id, program_id)", "unique order index scopes by account and program")
require(order_idempotency_sql, "archived_at is null", "archived orders do not block repurchase")
require(order_idempotency_sql, "status in ('pending', 'paid')", "only pending/paid orders are protected from duplicates")
require(app, 'if(orderError?.code==="23505")', "checkout recovers from concurrent duplicate order insert")
require(app, 'racedOrder=result.data;racedError=result.error;', "checkout re-reads the order created by a concurrent request")
require(app, 'if(racedOrder.status==="paid")', "checkout does not offer payment for an already paid order")


# Payment state transitions and immutable order fields are enforced in the database, not only by the admin UI.
for fragment, label in [
    ("create or replace function public.form_guard_order_update()", "database order update guard function"),
    ("if old.archived_at is not null then", "archived orders cannot be changed"),
    ("new.amount is distinct from old.amount", "order amount is immutable after creation"),
    ("new.currency is distinct from old.currency", "order currency is immutable after creation"),
    ("if old.status <> 'pending' then", "only pending orders can transition"),
    ("if new.status not in ('paid', 'rejected') then", "pending orders have explicit terminal transitions"),
    ("new.confirmed_by is distinct from auth.uid()", "paid order confirmation is tied to the acting administrator"),
    ("create trigger orders_guard_update", "database order update trigger"),
]:
    require(order_state_sql, fragment, label)
require(app, '.eq("id",orderId).eq("status","pending").is("archived_at",null)', "admin confirms only the exact pending non-archived order")
require(app, 'button.disabled=true;button.textContent="Сохраняем…";', "admin confirmation blocks double-clicks")
require(app, 'status.textContent="Не удалось подтвердить результат запроса. Обновляю список заказов для проверки статуса."', "admin confirmation timeout triggers a status refresh")

# Telegram notifications must cover new pending orders and the first transition to paid.
telegram_function = read("supabase/functions/order-telegram-notify/index.ts")
require(telegram_function, 'payload.type === "INSERT" && record.status === "pending"', "Telegram notification for newly created pending orders")
require(telegram_function, 'payload.type === "UPDATE"', "Telegram notification handles order updates")
require(telegram_function, 'record.status === "paid"', "Telegram payment notification requires paid status")
require(telegram_function, 'oldRecord?.status !== "paid"', "Telegram payment notification fires only on first transition to paid")
require(telegram_function, 'req.headers.get("x-order-notify-secret")', "Telegram webhook validates a shared secret")
require(telegram_function, 'Deno.env.get("TELEGRAM_BOT_TOKEN")', "Telegram bot token is read from Edge Function secrets")
require(telegram_function, 'Deno.env.get("TELEGRAM_CHAT_ID")', "Telegram chat ID is read from Edge Function secrets")
if "TELEGRAM_BOT_TOKEN" in app:
    print("ERROR: Telegram bot token must never appear in the public app.")
    failures += 1
# Payment messages and admin queue must share the exact order identifier for reliable matching.
require(app, '"Здравствуйте! Мой номер заказа: "+o.id+". Заказ на программу «"+p.title+"». Пришлите, пожалуйста, реквизиты для перевода."', "customer payment request includes the order ID")
require(app, "Номер заказа:</b> '+escapeAdminText(o.id)", "admin active order row displays the order ID")
require(app, "Пользователь:</b> '+escapeAdminText(o.user_id)", "admin active order row displays the account owner ID")
require(app, '"Здравствуйте! Мой номер заказа: "+order.id+". Я оформил(а) заказ на программу', "checkout payment request includes the created order ID")

# Table-level TRUNCATE bypasses row-level security; strip non-application privileges.
for fragment, label in [
    ("revoke truncate, references, trigger, maintain", "dangerous table privileges revoked from existing public tables"),
    ("on all tables in schema public", "revocation covers every current public table"),
    ("alter default privileges for role postgres in schema public", "future postgres-owned tables retain safe defaults"),
    ("Any future table created explicitly as supabase_admin", "future supabase-admin tables require an explicit privilege review"),
    ("from anon, authenticated", "public client roles lose dangerous table privileges"),
]:
    require(public_table_privileges_sql, fragment, label)

# The order-insert trigger uses fully qualified application objects and needs no writable search path.
require(order_trigger_search_path_sql, "alter function public.form_set_order_amount_from_program()", "order trigger search-path migration targets the intended function")
require(order_trigger_search_path_sql, "set search_path = ''", "order trigger runs with an empty search path")


if failures:
    print(f"\nCritical user-flow contract checks failed: {failures}.")
    sys.exit(1)

print("Critical user-flow contracts passed: authentication, account scoping, pending/paid order flow, admin guards, diary RLS, and cloud-progress RLS.")
 
