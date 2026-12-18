'use client';

const fallbackCss = `
:root{color-scheme:light;--bg:#F8F7F2;--surface:#FFFFFF;--text:#202B27;--muted:#505A56;--primary:#243F3A;--on-primary:#FFFFFF;--border:#78867D}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#0F1916;--surface:#172520;--text:#F4F4F4;--muted:#C1C6C4;--primary:#B8D6C3;--on-primary:#0F1916;--border:#929A96}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,sans-serif;line-height:1.6}
.dx-state{min-height:100dvh;display:grid;align-content:center;justify-items:center;text-align:center;gap:14px;padding:32px 20px}
.dx-state img{width:90px;height:90px;object-fit:contain}
.dx-kicker{margin:0;color:var(--muted);font-size:.72rem;font-weight:600;letter-spacing:.18em;text-transform:uppercase}
.dx-state h1{margin:0;color:var(--primary);font-family:Georgia,serif;font-weight:500;font-size:clamp(1.5rem,4vw,2.4rem);line-height:1.25}
.dx-state p{margin:0;max-width:480px;color:var(--muted)}
.dx-state small{color:var(--muted);font-size:.82rem}
.dx-hero-actions{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:12px;margin-top:6px}
.dx-primary-cta,.dx-secondary-cta{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:10px 20px;border-radius:999px;font:inherit;font-size:.9rem;text-decoration:none;cursor:pointer}
.dx-primary-cta{background:var(--primary);color:var(--on-primary);border:1px solid var(--primary)}
.dx-secondary-cta{background:var(--surface);color:var(--primary);border:1px solid var(--border)}
.dx-primary-cta:focus-visible,.dx-secondary-cta:focus-visible{outline:2px solid var(--primary);outline-offset:3px}
`;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <head>
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>Đông Xuyên • 东川</title>
        <style dangerouslySetInnerHTML={{ __html: fallbackCss }} />
      </head>
      <body>
        <main className="dx-state" role="alert">
          <img src="/pear-blossom.svg" alt="" width={90} height={90} decoding="async" />
          <p className="dx-kicker">ĐÔNG XUYÊN • 东川</p>
          <h1>Không gian tạm gián đoạn</h1>
          <p>Đã có sự cố ngoài dự kiến khi tải trang. Vui lòng thử lại.</p>
          {error.digest && <small>Mã đối chiếu: {error.digest}</small>}
          <div className="dx-hero-actions">
            <button type="button" className="dx-primary-cta" onClick={reset}>
              Thử lại
            </button>
            <a className="dx-secondary-cta" href="/">
              Về trang chủ
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
