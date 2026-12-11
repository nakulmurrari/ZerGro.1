import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, LogIn } from 'lucide-react';
import { HERO_MEDIA_PATH, ROLE_META } from '../data/seedData';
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
  const [email, setEmail] = useState('');
  const [shopId, setShopId] = useState('S1');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleRoleChange = (role: UserRole) => {
    setSelectedRole(role);
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (selectedRole === 'planner' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    const preset = ROLE_META[selectedRole].defaultUser;
    onAuthenticate(selectedRole === 'supermarket'
      ? {
          ...preset,
          id: `shop-${shopId.toLowerCase()}`,
          name: `Shop ${shopId}`,
          email: `${shopId.toLowerCase()}@zergro.local`,
          organization: 'ZERGRO Shop Network',
          location: `Branch ${shopId}`,
        }
      : {
          ...preset,
          email: trimmedEmail,
        });
  };

  const roleInfo = ROLE_META[selectedRole];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111815] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Visual Column */}
      <div aria-hidden="true" className="hidden lg:block lg:col-span-5 relative bg-[#111815] overflow-hidden">
        {!imgFailed ? (
          <img
            src={HERO_MEDIA_PATH}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-[#111815]" />
        )}
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-7 flex flex-col justify-between px-4 sm:px-8 lg:px-14 py-6 sm:py-10">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#525E58] hover:text-[#111815] min-h-[44px] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <img
            src="/assets/zergro-logo.png"
            alt="ZERGRO"
            className="h-10 w-auto"
          />
        </div>

        <div className="w-full max-w-[460px] mx-auto my-auto py-8">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111815]">
              Sign in to ZERGRO
            </h2>
          </div>

          {/* 2-Role Segmented Control */}
          <div className="mt-6">
            <span className="block text-xs font-medium text-[#525E58] mb-2">Workspace Portal</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EEF1EF] border border-[#E4E8E5]">
              {ROLES.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => handleRoleChange(role)}
                  className={`py-2.5 px-3 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                    selectedRole === role
                      ? 'bg-white text-[#111815] shadow-xs'
                      : 'text-[#525E58] hover:text-[#111815]'
                  }`}
                >
                  {ROLE_META[role].label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            {selectedRole === 'supermarket' ? (
              <div>
                <label htmlFor="shop-id" className="block text-xs font-medium text-[#525E58] mb-1.5">
                  Shop ID
                </label>
                <select
                  id="shop-id"
                  value={shopId}
                  onChange={(e) => setShopId(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#14532D]"
                >
                  {['S1', 'S2', 'S3', 'S4', 'S5'].map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#525E58] mb-1.5">
                  Work Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#14532D]"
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
                  className="w-full pl-3.5 pr-11 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-white text-sm text-[#111815] focus:outline-none focus:border-[#14532D]"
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

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#525E58] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="w-4 h-4 rounded border-[#D4DCD7] accent-[#14532D]"
                />
                <span>Keep me signed in on this device</span>
              </label>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-[#DC2626]">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {selectedRole === 'supermarket' ? `Sign In to ${shopId}` : `Sign In as ${roleInfo.label}`}
              </span>
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-[#E4E8E5]">
            <p className="text-xs font-medium text-[#525E58] mb-3">
              {selectedRole === 'supermarket'
                ? 'Use the shop ID assigned to your branch.'
                : 'Use your organization-issued planner email.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
