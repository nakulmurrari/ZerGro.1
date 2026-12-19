import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, LogIn } from 'lucide-react';
import { HERO_MEDIA_PATH, ROLE_META } from '../data/seedData';
import { loginWithDatabase } from '../data/authApi';
import { AuthUser, UserRole } from '../types/zergro';

interface LoginPageProps {
  initialRole?: UserRole;
  onBackToLanding: () => void;
  onAuthenticate: (user: AuthUser) => void;
}

const ROLES: UserRole[] = ['planner', 'supermarket'];

export const LoginPage: React.FC<LoginPageProps> = ({
  initialRole = 'planner',
  onBackToLanding,
  onAuthenticate,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);
  const [accessCode, setAccessCode] = useState('');
  const [email, setEmail] = useState('');
  const [shopId, setShopId] = useState('S1');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleRoleChange = (role: UserRole) => {
    setSelectedRole(role);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const authenticatedUser = await loginWithDatabase({
        role: selectedRole,
        accessCode,
        identifier: selectedRole === 'planner' ? email : shopId,
        password,
      });
      onAuthenticate(authenticatedUser);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111815] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Visual Column */}
      <div aria-hidden="true" className="hidden lg:block lg:col-span-5 bg-white p-5">
        <div className="relative h-full min-h-[calc(100vh-2.5rem)] overflow-hidden rounded-2xl border border-[#E4E8E5] bg-[#F3F5F4]">
          {!imgFailed ? (
            <img
              src={HERO_MEDIA_PATH}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-[#F3F5F4]" />
          )}
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-7 flex flex-col justify-between px-4 sm:px-8 lg:px-14 py-6 sm:py-10 bg-white">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#525E58] hover:text-[#111815] min-h-[44px] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <span aria-hidden="true" className="w-24" />
        </div>

        <div className="w-full max-w-[460px] mx-auto my-auto py-8 px-6 sm:px-8 rounded-2xl border border-[#E4E8E5] bg-white shadow-sm">
          <div className="mb-6">
            <img
              src="/assets/zergro-logo.png"
              alt="ZERGRO"
              className="h-10 w-auto mb-6"
            />
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111815]">
              Sign in to ZERGRO
            </h2>
          </div>

          {/* 2-Role Segmented Control */}
          <div className="mt-6">
            <span className="block text-xs font-medium text-[#525E58] mb-2">Role</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EEF1EF] border border-[#E4E8E5]">
              {ROLES.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => handleRoleChange(role)}
                  className={`py-2.5 px-3 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                    selectedRole === role
                      ? 'bg-[#16422E] text-white shadow-xs'
                      : 'text-[#525E58] hover:text-[#111815]'
                  }`}
                >
                  {ROLE_META[role].label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <label htmlFor="access-code" className="block text-xs font-medium text-[#525E58] mb-1.5">
                Access Code
              </label>
              <input
                id="access-code"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#16422E]"
              />
            </div>
            {selectedRole === 'supermarket' ? (
              <div>
                <label htmlFor="shop-id" className="block text-xs font-medium text-[#525E58] mb-1.5">
                  Shop ID
                </label>
                <select
                  id="shop-id"
                  value={shopId}
                  onChange={(e) => setShopId(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#16422E]"
                >
                  {['S1', 'S2', 'S3', 'S4', 'S5'].map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#525E58] mb-1.5">
                  Gmail / Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#16422E]"
                />
              </div>
            )}

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#525E58] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#16422E]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center text-[#525E58] hover:text-[#111815] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-[#525E58]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-lg bg-[#16422E] hover:bg-[#1B4332] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
