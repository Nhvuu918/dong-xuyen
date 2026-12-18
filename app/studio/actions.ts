'use server';
import {authClient} from '../../lib/auth';
import {parseContent} from '../../lib/content-schema';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';

async function requireAdmin(){
 const client=await authClient(true);
 const {data:{user},error}=await client.auth.getUser();
 if(error||!user?.email_confirmed_at)redirect('/login');
 const [session,admin]=await Promise.all([client.rpc('dx_session_active'),client.rpc('dx_is_admin')]);
 if(session.error||session.data!==true)redirect('/login?status=session');
 if(admin.error||admin.data!==true)redirect('/account');
 return client;
}
function parseForm(form:FormData){
 const raw=form.get('payload'),rev=form.get('revision');
 if(typeof raw!=='string'||raw.length>32768||typeof rev!=='string'||! /^(|[1-9][0-9]{0,18})$/.test(rev))return null;
 let parsed:unknown;try{parsed=JSON.parse(raw)}catch{return null}
 let origin='';try{if(process.env.SUPABASE_URL)origin=new URL(process.env.SUPABASE_URL).origin}catch{return null}
 const content=parseContent(parsed,origin);
 if(!content)return null;
 return {content,revision:rev};
}
export async function publish(form:FormData):Promise<{status:string;revision?:string}>{
 const client=await requireAdmin();const parsed=parseForm(form);if(!parsed)return {status:'invalid'};
 const result=await client.rpc('dx_publish_home',{p_payload:parsed.content,p_expected_revision:parsed.revision||null});
 if(result.error)return {status:result.error.code==='40001'?'conflict':'failed'};
 revalidatePath('/');
 revalidatePath('/studio');
 return {status:'published',revision:String(result.data)};
}
export async function saveDraft(form:FormData):Promise<{status:string}>{
 const client=await requireAdmin();const parsed=parseForm(form);if(!parsed)return {status:'invalid'};
 const result=await client.rpc('dx_save_home_draft',{p_payload:parsed.content,p_base_revision:parsed.revision||null});
 return {status:result.error?'failed':'saved'};
}
export async function deleteDraft():Promise<{status:string}>{
 const client=await requireAdmin();const result=await client.rpc('dx_delete_home_draft');
 return {status:result.error?'failed':'deleted'};
}
