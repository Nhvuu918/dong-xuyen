'use client';

import { type KeyboardEvent, useId, useRef, useState } from 'react';
import NavIcon from '../app/frontend-icons';
import { SubmitButton } from './submit-button';

export type ServerFormAction = (formData: FormData) => void | Promise<void>;
export type AuthMode = 'login' | 'signup';

function PasswordField({
  label,
  name,
  autoComplete,
  minLength,
  maxLength = 128,
  placeholder,
  value,
  onValueChange,
  ariaInvalid,
}: {
  label: string;
  name: string;
  autoComplete: 'current-password' | 'new-password';
  minLength: number;
  maxLength?: number;
  placeholder?: string;
  value?: string;
  onValueChange?: (next: string) => void;
  ariaInvalid?: boolean;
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
          value={value}
          onChange={onValueChange ? (event) => onValueChange(event.target.value) : undefined}
          aria-invalid={ariaInvalid}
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
  const loginTabRef = useRef<HTMLButtonElement>(null);
  const signupTabRef = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const loginTabId = `${baseId}-tab-login`;
  const signupTabId = `${baseId}-tab-signup`;
  const panelId = `${baseId}-panel`;
  const emailId = `${baseId}-email`;
  const isSignup = mode === 'signup';

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    let nextMode: AuthMode | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      nextMode = isSignup ? 'login' : 'signup';
    } else if (event.key === 'Home') {
      nextMode = 'login';
    } else if (event.key === 'End') {
      nextMode = 'signup';
    }
    if (!nextMode) return;
    event.preventDefault();
    setMode(nextMode);
    if (nextMode === 'login') loginTabRef.current?.focus();
    else signupTabRef.current?.focus();
  }

  return (
    <div className="dx-auth-tabs-wrap">
      <div className="dx-auth-tabs" role="tablist" aria-label="Chọn hình thức xác thực">
        <button
          ref={loginTabRef}
          type="button"
          role="tab"
          id={loginTabId}
          aria-selected={!isSignup}
          aria-controls={panelId}
          tabIndex={!isSignup ? 0 : -1}
          className={!isSignup ? 'dx-auth-tab is-active' : 'dx-auth-tab'}
          onClick={() => setMode('login')}
          onKeyDown={handleTabKeyDown}
        >
          Đăng nhập
        </button>
        <button
          ref={signupTabRef}
          type="button"
          role="tab"
          id={signupTabId}
          aria-selected={isSignup}
          aria-controls={panelId}
          tabIndex={isSignup ? 0 : -1}
          className={isSignup ? 'dx-auth-tab is-active' : 'dx-auth-tab'}
          onClick={() => setMode('signup')}
          onKeyDown={handleTabKeyDown}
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
          pendingText="Đang xử lý…"
          className="dx-auth-submit"
        >
          {isSignup ? 'Đăng ký bằng Gmail' : 'Đăng nhập'}
        </SubmitButton>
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
      <SubmitButton pendingText="Đang gửi…" className="dx-auth-submit">
        Gửi hướng dẫn đặt lại mật khẩu
      </SubmitButton>
    </form>
  );
}

export function UpdatePasswordForm({ action }: { action: ServerFormAction }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const mismatch = confirmation.length > 0 && password !== confirmation;

  return (
    <form action={action} className="auth-form">
      <PasswordField
        label="Mật khẩu mới (12–128 ký tự)"
        name="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        placeholder="Tối thiểu 12 ký tự"
        value={password}
        onValueChange={setPassword}
      />
      <PasswordField
        label="Nhập lại mật khẩu"
        name="confirmation"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        placeholder="Nhập lại mật khẩu mới"
        value={confirmation}
        onValueChange={setConfirmation}
        ariaInvalid={mismatch || undefined}
      />
      {mismatch && (
        <p className="dx-auth-alert" role="status" aria-live="polite">
          Mật khẩu nhập lại chưa khớp với mật khẩu mới.
        </p>
      )}
      <SubmitButton pendingText="Đang cập nhật…" className="dx-auth-submit">
        Cập nhật mật khẩu
      </SubmitButton>
    </form>
  );
}
