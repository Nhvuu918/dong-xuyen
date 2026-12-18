'use server';
import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {authClient} from '../../lib/auth';
import {isCommunityUuid} from '../../lib/community-security';
import {isOwnedMemberMediaPath} from '../../lib/runtime-config';
import {audiences,feelings,wallId,wallUrl} from '../../lib/wall';

const actions=new Set(['publish','edit','delete','comment','remove_comment','react']);

export async function writeWall(owner:string,cursor:string|null,action:string,post:string|null,revision:number|null,form:FormData){
  if(!isCommunityUuid(owner)) redirect('/community');
  const before=wallId(cursor);
  const target=wallId(post);
  const openThread=wallId(form.get('thread'));
  const openOlder=openThread?wallId(form.get('older')):null;
  const client=await authClient(true);
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError || !user?.email_confirmed_at) redirect('/login');
  const session=await client.rpc('dx_session_active');
  if(session.error || session.data!==true) redirect('/login?status=session');
  if(!actions.has(action)) redirect(wallUrl(owner,before,openThread,openOlder,'invalid'));
  if(action==='publish' && owner!==user.id) redirect('/account');

  const body=String(form.get('body')??'').trim();
  const value=String(form.get('value')??'');
  const mediaPath=String(form.get('media_path')??'').trim();
  const commentId=wallId(form.get('comment'));
  if(mediaPath && (!['publish','edit'].includes(action) || !isOwnedMemberMediaPath(mediaPath,user.id))) {
    redirect(wallUrl(owner,before,openThread,openOlder,'invalid',target));
  }
  if((action==='publish'||action==='edit') && ((!body && !mediaPath) || [...body].length>3000 || !Object.hasOwn(audiences,value))) {
    redirect(wallUrl(owner,before,openThread,openOlder,'invalid',target));
  }
  if(action==='comment' && (!target || !body || [...body].length>800)) {
    redirect(wallUrl(owner,before,target??openThread,openOlder,'invalid',target));
  }
  if(action==='react' && (!target || (value!=='clear' && !Object.hasOwn(feelings,value)))) {
    redirect(wallUrl(owner,before,openThread,openOlder,'invalid',target));
  }
  if(action==='remove_comment' && (!target || !commentId)) {
    redirect(wallUrl(owner,before,target??openThread,openOlder,'invalid',target));
  }

  const {error,data}=await client.rpc('dx_wall_write',{
    p_action:action,p_post:target,p_comment:commentId,
    p_body:body,p_value:value,p_revision:revision,p_media:mediaPath||null
  });
  if(error || !data) {
    const status=error?.code==='40001'?'stale':error?.code==='22023'?'invalid':'failed';
    redirect(wallUrl(owner,before,openThread,openOlder,status,target));
  }
  revalidatePath('/members/'+owner);
  if(action==='publish') redirect(wallUrl(owner,null,null,null,'',typeof data==='string'?data:null));
  if(action==='delete') redirect(wallUrl(owner,before,openThread===target?null:openThread,openThread===target?null:openOlder));
  if(action==='comment') redirect(wallUrl(owner,before,target,null,'',target));
  if(action==='remove_comment') redirect(wallUrl(owner,before,target,openOlder,'',target));
  redirect(wallUrl(owner,before,openThread,openOlder,'',target));
}

export async function reportWallContent(owner:string,cursor:string|null,post:string,comment:string|null,form:FormData){
  if(!isCommunityUuid(owner)) redirect('/community');
  const before=wallId(cursor);
  const targetPost=wallId(post);
  const targetComment=wallId(comment);
  const openThread=wallId(form.get('thread'));
  const openOlder=openThread?wallId(form.get('older')):null;
  const client=await authClient(true);
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError || !user?.email_confirmed_at) redirect('/login');
  const session=await client.rpc('dx_session_active');
  if(session.error || session.data!==true) redirect('/login?status=session');

  const reason=String(form.get('reason')??'').trim();
  const details=String(form.get('details')??'').trim();
  if(!targetPost || (comment!==null && !targetComment) || [...reason].length<2 || [...reason].length>80 || [...details].length>1000) {
    redirect(wallUrl(owner,before,openThread,openOlder,'report_failed',targetPost));
  }
  const {data,error}=await client.rpc('dx_wall_report',{
    p_target_type:targetComment?'comment':'post',
    p_post:targetPost,
    p_comment:targetComment,
    p_reason:reason,
    p_details:details,
  });
  redirect(wallUrl(owner,before,openThread,openOlder,error||!data?'report_failed':'reported',targetPost));
}
