'use client';

import { useId, useState } from 'react';
import { useFormStatus } from 'react-dom';
import NavIcon from '../app/frontend-icons';

export type ServerFormAction = (formData: FormData) => void | Promise<void>;
export type AuthMode = 'login' | 'signup';

function SubmitButton({
  label,
  pendingLabel = 'Đang xử lý…',
  name,
  value,
  className,
}: {
  label: string;
  pendingLabel?: string;
  name?: string;
  value?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      aria-disabled={pending}
      className={className}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

function PasswordField({
  label,
  name,
  autoComplete,
  minLength,
  maxLength = 128,
  placeholder,
}: {
  label: string;
  name: string;
  autoComplete: 'current-password' | 'new-password';
  minLength: number;
  maxLength?: number;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  const inputId = useId();

  return (
    <div className="dx-field">
      <label htmlFor={inputId}>{label}</label>
      <div className="dx-password-field">
        <input
          id={inputId}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          maxLength={maxLength}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="dx-password-toggle"
          aria-pressed={visible}
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          onClick={() => setVisible((prev) => !prev)}
        >
          <NavIcon name={visible ? 'eyeOff' : 'eye'} size={18} />
        </button>
      </div>
    </div>
  );
}

export function LoginForm({
  action,
  initialMode = 'login',
}: {
  action: ServerFormAction;
  initialMode?: AuthMode;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const baseId = useId();
  const loginTabId = `${baseId}-tab-login`;
  const signupTabId = `${baseId}-tab-signup`;
  const panelId = `${baseId}-panel`;
  const emailId = `${baseId}-email`;
  const isSignup = mode === 'signup';

  return (
    <div className="dx-auth-tabs-wrap">
      <div className="dx-auth-tabs" role="tablist" aria-label="Chọn hình thức xác thực">
        <button
          type="button"
          role="tab"
          id={loginTabId}
          aria-selected={!isSignup}
          aria-controls={panelId}
          className={!isSignup ? 'dx-auth-tab is-active' : 'dx-auth-tab'}
          onClick={() => setMode('login')}
        >
          Đăng nhập
        </button>
        <button
          type="button"
          role="tab"
          id={signupTabId}
          aria-selected={isSignup}
          aria-controls={panelId}
          className={isSignup ? 'dx-auth-tab is-active' : 'dx-auth-tab'}
          onClick={() => setMode('signup')}
        >
          Đăng ký Gmail
        </button>
      </div>

      <form
        action={action}
        className="auth-form"
        role="tabpanel"
        id={panelId}
        aria-labelledby={isSignup ? signupTabId : loginTabId}
      >
        {isSignup && (
          <p className="dx-auth-hint">
            Đăng ký tài khoản mới chỉ hỗ trợ địa chỉ <strong>@gmail.com</strong> với mật khẩu dài từ{' '}
            <strong>12–128 ký tự</strong>.
          </p>
        )}

        <div className="dx-field">
          <label htmlFor={emailId}>{isSignup ? 'Email (@gmail.com)' : 'Email'}</label>
          <input
            id={emailId}
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={isSignup ? 'tenban@gmail.com' : 'tenban@example.com'}
          />
        </div>

        <PasswordField
          key={mode}
          label={isSignup ? 'Mật khẩu (12–128 ký tự)' : 'Mật khẩu'}
          name="password"
          autoComplete={isSignup ? 'new-password' : 'current-password'}
          minLength={isSignup ? 12 : 8}
          maxLength={128}
          placeholder={isSignup ? 'Tối thiểu 12 ký tự' : 'Tối thiểu 8 ký tự'}
        />

        <SubmitButton
          name="mode"
          value={mode}
          label={isSignup ? 'Đăng ký bằng Gmail' : 'Đăng nhập'}
          className="dx-auth-submit"
        />
      </form>
    </div>
  );
}

export function ForgotPasswordForm({ action }: { action: ServerFormAction }) {
  const emailId = useId();

  return (
    <form action={action} className="auth-form">
      <div className="dx-field">
        <label htmlFor={emailId}>Email đã đăng ký</label>
        <input
          id={emailId}
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="tenban@example.com"
        />
      </div>
      <SubmitButton label="Gửi hướng dẫn đặt lại mật khẩu" className="dx-auth-submit" />
    </form>
  );
}

export function UpdatePasswordForm({ action }: { action: ServerFormAction }) {
  return (
    <form action={action} className="auth-form">
      <PasswordField
        label="Mật khẩu mới (12–128 ký tự)"
        name="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        placeholder="Tối thiểu 12 ký tự"
      />
      <PasswordField
        label="Nhập lại mật khẩu"
        name="confirmation"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        placeholder="Nhập lại mật khẩu mới"
      />
      <SubmitButton label="Cập nhật mật khẩu" className="dx-auth-submit" />
    </form>
  );
}
