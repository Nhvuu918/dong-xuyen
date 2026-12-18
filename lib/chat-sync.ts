export type ViewState = {
  online:boolean; visible:boolean; focused:boolean;
  atEnd:boolean; historyOpen:boolean;
};
export function mayAcknowledge(view:ViewState) {
  return view.online && view.visible && view.focused && view.atEnd && !view.historyOpen;
}
export function syncLabel(online:boolean, live:boolean) {
  return !online ? 'Ngoại tuyến' : live ? 'Đang trực tuyến' : 'Cập nhật định kỳ';
}

export function retryDelay(attempt:number) {
  return Math.min(30000,1000 * 2 ** Math.max(0,attempt));
}

export function matchesMember(member:{display_name:string;role:string}, term:string, role:string) {
  const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');
  return (!role || member.role===role) && fold(member.display_name).includes(fold(term.trim()));
}

// null means the old tail fell out of the bounded live window.
export function incomingSince(rows:readonly {id:string;sender_id:string;deleted_at:string|null}[],anchor:string,user:string) {
  const index=rows.findIndex(row=>row.id===anchor);
  if(index<0) return null;
  return rows.slice(index+1).filter(row=>row.sender_id!==user && !row.deleted_at).length;
}

// Each subscription owns its callbacks. Closing an old socket must not
// invalidate the new subscription, even if CLOSED arrives asynchronously.
export function createChatLink(
  subscribe:(signal:(live:boolean)=>void)=>()=>void,
  schedule:(work:()=>void,delay:number)=>()=>void,
  status:(live:boolean)=>void
) {
  let epoch=0, attempts=0;
  let close:(()=>void)|undefined;
  let cancel:(()=>void)|undefined;
  function stop() {
    epoch++;
    cancel?.();
    cancel=undefined;
    const previous=close;
    close=undefined;
    previous?.();
  }
  function connect() {
    stop();
    const ticket=epoch;
    function signal(live:boolean) {
      if(ticket!==epoch) return;
      status(live);
      if(live) {
        attempts=0;
        cancel?.();
        cancel=undefined;
      } else if(!cancel) {
        cancel=schedule(()=>{if(ticket===epoch) connect();},retryDelay(attempts++));
      }
    }
    try { close=subscribe(signal); } catch { signal(false); }
  }
  return {connect,stop};
}
