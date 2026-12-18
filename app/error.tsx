'use client';
export default function ErrorPage({reset}:{error:Error & {digest?:string};reset:()=>void}){return <main className="dx-state" role="alert"><img src="/pear-blossom.svg" alt=""/><h1>Chưa thể tải nội dung</h1><p>Vui lòng thử lại hoặc trở về trang chủ.</p><div><button type="button" onClick={reset}>Thử lại</button> <a href="/">Trang chủ</a></div></main>}
