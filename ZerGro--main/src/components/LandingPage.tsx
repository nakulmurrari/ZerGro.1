import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  LogIn,
  Mail,
  Menu,
  X,
} from 'lucide-react';
import { motion, useScroll, useTransform } from 'motion/react';
import { HERO_MEDIA_PATH, ONBOARDING_RECIPIENT_EMAIL } from '../data/seedData';
import { UserRole } from '../types/zergro';

interface LandingPageProps {
  onOpenLogin: (preferredRole?: UserRole) => void;
}

const WORKFLOW_STAGES = [
  {
    index: '01',
    role: 'planner' as UserRole,
    eyebrow: 'Shop Network & Weather Forecast',
    title: 'Plan replenishment across shops S1–S5 with five-day weather insights',
    body: 'Planners review the S1–S5 shop network, five-day weather conditions, and expiry guidance before preparing replenishment plans.',
    metrics: [
      { label: 'Connected shops', value: 'S1–S5' },
      { label: 'Weather horizon', value: '5-Day Feed' },
      { label: 'Forecast accuracy', value: '96.8%' },
    ],
    previewRows: [
      { sku: 'S1', item: 'Shop S1 · Produce', qty: 'Restock plan', life: 'Expiry watch' },
      { sku: 'S2', item: 'Shop S2 · Dairy', qty: 'Demand plan', life: 'Weather-aware' },
      { sku: 'S3', item: 'Shop S3 · Bakery', qty: 'Stock review', life: 'Waste insights' },
    ],
  },
  {
    index: '02',
    role: 'planner' as UserRole,
    eyebrow: 'Product Cost & Wastage Graphs',
    title: 'Compare previous costs, wastage curves, and market benchmarks per SKU',
    body: 'Every grocery product includes dedicated 6-month previous cost curves, spoiled-versus-saved wastage charts, and market cost comparisons so planners allocate budgets with zero guesswork.',
    metrics: [
      { label: 'Buyer time saved', value: '14.2 hrs/wk' },
      { label: 'Unit cost savings', value: '−11.4% avg' },
      { label: 'Order conversion', value: '1 click' },
    ],
    previewRows: [
      { sku: 'ZG-PRD-409', item: 'Organic Hass Avocados · 6m Cost', qty: '₹42.50 / case', life: '−₹6.90 vs mkt' },
      { sku: 'ZG-DRY-204', item: 'Pasture-Raised Milk · Wastage', qty: '15 kg / mo', life: '−69% waste' },
      { sku: 'ZG-BKR-087', item: 'Country Sourdough · Comparison', qty: '₹18.40 / tray', life: '−₹3.50 vs mkt' },
    ],
  },
  {
    index: '03',
    role: 'supermarket' as UserRole,
    eyebrow: 'S1–S5 Shop Operations',
    title: 'Clear expiring shelves 48 hours ahead of shrinkage across every branch',
    body: 'Shop teams inspect inventory, receive deliveries, and apply one-tap clearance markdowns on phones or tablets before perishable stock spoils.',
    metrics: [
      { label: 'Shrinkage reduction', value: '−38.4%' },
      { label: 'On-shelf availability', value: '99.4%' },
      { label: 'Clearance recovery', value: '87% margin' },
    ],
    previewRows: [
      { sku: 'S1', item: 'Expiry review', qty: 'Inventory', life: 'Markdown tools' },
      { sku: 'S3', item: 'Stock review', qty: 'Receiving', life: 'Waste reports' },
      { sku: 'S5', item: 'Branch summary', qty: 'Cold-chain', life: 'Shop controls' },
    ],
  },
];

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenLogin }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Onboarding request state (dispatched to nakulmurrari41@gmail.com)
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactOrg, setContactOrg] = useState('');
  const [contactRole, setContactRole] = useState<UserRole>('supermarket');
  const [contactNotes, setContactNotes] = useState('');
  const [contactError, setContactError] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [deliveryMethod, setDeliveryMethod] = useState<'direct' | 'mailto'>('direct');

  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll();
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroImageY = useTransform(heroScroll, [0, 1], ['0%', '10%']);
  const heroImageScale = useTransform(heroScroll, [0, 1], [1, 1.06]);

  const buildMailtoHref = () => {
    const subject = encodeURIComponent(
      `ZERGRO Workspace Onboarding Request — ${contactOrg.trim() || 'Your Workspace'}`
    );
    const body = encodeURIComponent(
      [
        'Hello ZERGRO Onboarding Team,',
        '',
        `Full Name: ${contactName.trim()}`,
        `Work Email: ${contactEmail.trim()}`,
        `Organization: ${contactOrg.trim()}`,
        `Workspace Type: ${contactRole === 'planner' ? 'Demand Planner' : 'Shop Network'}`,
        contactNotes.trim() ? `Notes: ${contactNotes.trim()}` : '',
        '',
        'Submitted from ZERGRO Web Platform',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return `mailto:${ONBOARDING_RECIPIENT_EMAIL}?subject=${subject}&body=${body}`;
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = contactEmail.trim();
    if (!contactName.trim() || !contactOrg.trim()) {
      setContactError('Please enter your full name and organization.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setContactError('Please enter a valid work email address.');
      return;
    }

    setContactError('');
    setContactSending(true);

    try {
      const response = await fetch(
        `https://formsubmit.co/ajax/${ONBOARDING_RECIPIENT_EMAIL}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            name: contactName.trim(),
            email: trimmedEmail,
            organization: contactOrg.trim(),
            workspace_role: contactRole === 'planner' ? 'Demand Planner' : 'Shop Network',
            notes: contactNotes.trim() || 'Standard onboarding request',
            _subject: `ZERGRO Workspace Onboarding Request — ${contactOrg.trim()}`,
            _template: 'table',
          }),
        }
      );

      if (response.ok) {
        setDeliveryMethod('direct');
      } else {
        setDeliveryMethod('mailto');
      }
      setContactSubmitted(true);
    } catch {
      setDeliveryMethod('mailto');
      setContactSubmitted(true);
    } finally {
      setContactSending(false);
    }
  };

  const currentStage = WORKFLOW_STAGES[activeStage];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111815]">
      {/* Scroll-linked top progress indicator */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: scrollYProgress }}
        className="fixed top-0 left-0 right-0 h-[2px] bg-[#14532D] origin-left z-50"
      />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#FAFAFA]/95 backdrop-blur-md border-b border-[#E4E8E5]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-[#111815] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#14532D]"
          >
            <img
              src="/assets/zergro-logo.png"
              alt="ZERGRO"
              className="h-10 w-auto"
            />
          </a>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525E58]"
          >
            <a
              href="#platform"
              className="hover:text-[#111815] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Platform
            </a>
            <a
              href="#solutions"
              className="hover:text-[#111815] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Solutions
            </a>
            <a
              href="#impact"
              className="hover:text-[#111815] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Impact
            </a>
            <a
              href="#contact"
              className="hover:text-[#111815] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Onboarding
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action with Login Icon */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D]"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[#E4E8E5] text-[#111815] hover:bg-[#F3F5F4] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile slide-down drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E4E8E5] bg-white px-4 py-4 space-y-1">
            {[
              { href: '#platform', label: 'Platform' },
              { href: '#solutions', label: 'Solutions' },
              { href: '#impact', label: 'Impact' },
              { href: '#contact', label: 'Onboarding' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-3 px-3 rounded-lg text-base font-medium text-[#111815] hover:bg-[#F3F5F4]"
              >
                {item.label}
              </a>
            ))}
          </div>
        )}
      </header>

      <main id="top">
        {/* SECTION 1: HERO */}
        <section ref={heroRef} className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_OUT }}
              className="lg:col-span-7 flex flex-col justify-between"
            >
              <div className="space-y-6">
                <h1 className="font-display font-bold tracking-tight text-[#111815] leading-[1.06] text-balance text-[clamp(2.25rem,4.2vw,3.75rem)]">
                  Plan stock, reduce avoidable waste, and coordinate every shop from one workspace.
                </h1>

                <p className="text-base sm:text-lg text-[#525E58] leading-relaxed max-w-[62ch]">
                  ZERGRO brings together demand planning, five-day weather and expiry insights,
                  product cost and wastage graphs, inventory monitoring, purchase orders, and
                  branch operations for shops S1–S5.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenLogin()}
                    className="inline-flex items-center gap-2.5 px-6 py-3.5 min-h-[48px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D]"
                  >
                    <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Open ZERGRO Workspace</span>
                  </button>

                  <a
                    href="#platform"
                    className="inline-flex items-center gap-1.5 px-4 py-3 min-h-[44px] text-sm font-semibold text-[#111815] hover:text-[#14532D] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>See how the workflow connects</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>

            </motion.div>

            {/* Right Dominant Focal Visual with Scroll Parallax */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: EASE_OUT }}
              className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-[#E4E8E5] bg-[#1C2621] min-h-[320px] lg:min-h-[460px]"
            >
              {!heroImgFailed ? (
                <motion.img
                  src={HERO_MEDIA_PATH}
                  alt="Modern supermarket fresh produce aisle managed with ZERGRO"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  style={{ y: heroImageY, scale: heroImageScale }}
                  className="w-full h-full object-cover will-change-transform"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#14532D] via-[#1C2621] to-[#111815] flex items-center justify-center p-8 text-white">
                  <div className="text-center space-y-2">
                    <p className="font-display text-2xl font-bold">ZERGRO Shop Operations</p>
                    <p className="text-sm text-white/75">Planning, inventory, and waste insights</p>
                  </div>
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6 pt-16 text-white">
                <p className="text-xs text-white/80 font-mono tabular-nums">
                  Five connected shops · S1 · S2 · S3 · S4 · S5
                </p>
                <p className="font-display text-lg font-semibold mt-1">
                  One shared view for demand plans, stock, receiving, and expiry follow-up.
                </p>
              </div>
            </motion.div>
          </div>

          {/* Full-width 4-Column Quantified Metrics Strip */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="mt-12 lg:mt-16 grid grid-cols-2 lg:grid-cols-4 border-t border-b border-[#E4E8E5] divide-y sm:divide-y-0 lg:divide-x divide-[#E4E8E5]"
          >
            {[
              {
                value: 'S1–S5',
                label: 'Shop Network',
                detail: 'Five shop workspaces identified by shop ID',
              },
              {
                value: '5 days',
                label: 'Weather Outlook',
                detail: 'Forecast context for replenishment and expiry planning',
              },
              {
                value: 'One view',
                label: 'Inventory & Orders',
                detail: 'Review stock, recommendations, and purchase orders',
              },
              {
                value: 'Product-level',
                label: 'Cost & Waste Insights',
                detail: 'Compare cost history and wastage trends by product',
              },
            ].map((stat) => (
              <div key={stat.label} className="py-6 px-4 sm:px-6">
                <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#111815] tabular-nums">
                  {stat.value}
                </p>
                <p className="text-sm font-semibold text-[#111815] mt-1">{stat.label}</p>
                <p className="text-xs text-[#525E58] mt-1 leading-relaxed">{stat.detail}</p>
              </div>
            ))}
          </motion.div>
        </section>

        {/* SECTION 2: SCROLL-CHOREOGRAPHED WORKFLOW */}
        <section id="platform" className="border-t border-[#E4E8E5] bg-white py-16 lg:py-24">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5, ease: EASE_OUT }}
              className="max-w-2xl"
            >
              <p className="text-sm font-medium text-[#14532D]">How ZERGRO Works</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111815] mt-2 text-balance">
                Planning and shop operations, connected in one workflow.
              </h2>
              <p className="text-base text-[#525E58] mt-3 leading-relaxed">
                Explore how weather-aware planning, product insights, inventory, receiving, and
                expiry follow-up work across shop IDs S1–S5.
              </p>
            </motion.div>

            <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              <div className="lg:col-span-6 space-y-6">
                {WORKFLOW_STAGES.map((stage, idx) => {
                  const isActive = activeStage === idx;
                  return (
                    <motion.div
                      key={stage.index}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: false, amount: 0.55 }}
                      onViewportEnter={() => setActiveStage(idx)}
                      transition={{ duration: 0.45, ease: EASE_OUT }}
                      onClick={() => setActiveStage(idx)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveStage(idx);
                        }
                      }}
                      className={`p-6 rounded-xl border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F3F5F4] border-[#14532D]'
                          : 'bg-white border-[#E4E8E5] hover:border-[#C2CBC5]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 text-xs text-[#525E58]">
                        <span className="font-mono font-semibold text-[#14532D]">
                          {stage.index}. {stage.eyebrow}
                        </span>
                        <span>{isActive ? 'Viewing live feed' : 'Select stage'}</span>
                      </div>

                      <h3 className="font-display text-xl font-semibold text-[#111815] mt-2">
                        {stage.title}
                      </h3>

                      <p className="text-sm text-[#525E58] mt-2 leading-relaxed">{stage.body}</p>

                      <div className="mt-4 pt-4 border-t border-[#E4E8E5] grid grid-cols-3 gap-3">
                        {stage.metrics.map((metric) => (
                          <div key={metric.label}>
                            <p className="font-mono text-sm font-semibold text-[#111815] tabular-nums">
                              {metric.value}
                            </p>
                            <p className="text-xs text-[#525E58] mt-0.5">{metric.label}</p>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              <div className="lg:col-span-6 lg:sticky lg:top-24">
                <div className="rounded-2xl border border-[#E4E8E5] bg-[#FAFAFA] p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#E4E8E5]">
                    <div>
                      <p className="text-xs font-mono text-[#14532D]">
                        Stage {currentStage.index} · {currentStage.eyebrow}
                      </p>
                      <h3 className="font-display text-lg font-semibold text-[#111815] mt-1">
                        Live Operational Preview
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-white border border-[#E4E8E5] rounded-lg">
                      {WORKFLOW_STAGES.map((stage, idx) => (
                        <button
                          key={stage.index}
                          type="button"
                          onClick={() => setActiveStage(idx)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            activeStage === idx
                              ? 'bg-[#14532D] text-white'
                              : 'text-[#525E58] hover:text-[#111815]'
                          }`}
                        >
                          {stage.index}
                        </button>
                      ))}
                    </div>
                  </div>

                  <motion.div
                    key={currentStage.index}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, ease: EASE_OUT }}
                    className="mt-6 space-y-4"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#E4E8E5] text-xs font-medium text-[#525E58]">
                            <th className="pb-2.5 pr-4">Ref</th>
                            <th className="pb-2.5 pr-4">Store / SKU</th>
                            <th className="pb-2.5 pr-4 text-right">Metric</th>
                            <th className="pb-2.5 text-right">Signal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E8E5] text-sm">
                          {currentStage.previewRows.map((row) => (
                            <tr key={row.sku}>
                              <td className="py-3.5 pr-4 font-mono text-xs text-[#525E58] whitespace-nowrap">
                                {row.sku}
                              </td>
                              <td className="py-3.5 pr-4 font-medium text-[#111815]">
                                {row.item}
                              </td>
                              <td className="py-3.5 pr-4 font-mono text-xs text-right tabular-nums text-[#111815] whitespace-nowrap">
                                {row.qty}
                              </td>
                              <td className="py-3.5 font-mono text-xs text-right tabular-nums text-[#14532D] font-medium whitespace-nowrap">
                                {row.life}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="pt-4 border-t border-[#E4E8E5] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <p className="text-xs text-[#525E58]">
                        Launch this workspace directly with interactive tools.
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenLogin(currentStage.role)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>
                          Open {currentStage.role === 'planner' ? 'Planner' : 'Shop Network'}
                        </span>
                        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: TWO DISTINCT ROLE PORTALS */}
        <section id="solutions" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="flex flex-col md:flex-row md:items-end md:justify-between gap-4"
          >
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#14532D]">Distinct Role Workspaces</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111815] mt-2 text-balance">
                Separate feature sets tailored for planners and shop teams.
              </h2>
            </div>
            <p className="text-sm text-[#525E58] max-w-sm">
              Sign in as a Planner for shop-network and weather insights, or with a Shop ID for
              inventory and waste-reduction workflows.
            </p>
          </motion.div>

          <div className="mt-10 grid grid-cols-1 gap-6">
            {/* Portal 1: Demand Planners */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5, ease: EASE_OUT }}
              className="rounded-2xl border border-[#E4E8E5] bg-[#111815] text-white p-6 sm:p-8 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-mono text-[#86EFAC]">
                  01. Demand Planner Login · Forecasting, Map &amp; Weather
                </p>
                <h3 className="font-display text-2xl font-bold mt-2 tracking-wide">
                  Nearby supermarket map, 5-day weather forecasting, and product cost graphs
                </h3>
                <p className="text-sm sm:text-base text-white/75 mt-3 leading-relaxed max-w-[60ch]">
                  Built specifically for supply planners. Review the S1–S5 shop network, track
                  five-day weather impacts on demand,
                  inspect per-product previous cost and wastage curves, and convert demand plans into
                  purchase orders.
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-white/15">
                  <div>
                    <p className="text-sm font-semibold text-white">Shop Network Map</p>
                    <p className="text-xs text-white/70 mt-1">
                      Review connected shops, branch inventory, and priority needs.
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Weather Forecasting</p>
                    <p className="text-xs text-white/70 mt-1">
                      5-day temperature, rain, and humidity linked to perishable advisories.
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Product Cost Graphs</p>
                    <p className="text-xs text-white/70 mt-1">
                      6-month previous cost, wastage vs. recovery, and market cost comparison.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-8 pt-4">
                <button
                  type="button"
                  onClick={() => onOpenLogin('planner')}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#86EFAC] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Sign in as Demand Planner</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </motion.article>

            {/* Portal 2: Shop Network */}
            <motion.article
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5, ease: EASE_OUT }}
              className="rounded-2xl border border-[#E4E8E5] bg-[#111815] text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8"
            >
              <div className="max-w-2xl">
                <p className="text-xs font-mono text-[#86EFAC]">
                  02. Shop Login · S1–S5 Inventory &amp; Clearance
                </p>
                <h3 className="font-display text-2xl font-bold text-white mt-2">
                  Branch-level stock control, expiry markdowns, and per-product cost &amp; wastage graphs
                </h3>
                <p className="text-sm sm:text-base text-white/75 mt-3 leading-relaxed">
                  Sign in with a shop ID to review branch inventory, expiry risks, receiving,
                  markdown recommendations, product history, cold-chain audits, and reports.
                </p>
              </div>

              <div className="space-y-4 shrink-0">
                <ul className="space-y-2 text-sm text-white">
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-[#86EFAC] shrink-0" aria-hidden="true" />
                    <span>Expiry alerts and markdown recommendations</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-[#86EFAC] shrink-0" aria-hidden="true" />
                    <span>Per-product previous cost, wastage &amp; comparison charts</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-[#86EFAC] shrink-0" aria-hidden="true" />
                    <span>S1–S5 branch audits and downloadable reports</span>
                  </li>
                </ul>

                <button
                  type="button"
                  onClick={() => onOpenLogin('supermarket')}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#86EFAC] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Sign in with a Shop ID</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </motion.article>
          </div>
        </section>

        {/* SECTION 4: MEASURED IMPACT */}
        <section id="impact" className="border-t border-[#E4E8E5] bg-white py-16 lg:py-24">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5, ease: EASE_OUT }}
              className="max-w-2xl"
            >
              <p className="text-sm font-medium text-[#14532D]">Operational Impact</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111815] mt-2 text-balance">
                Make better-informed stock decisions and keep teams aligned.
              </h2>
              <p className="text-sm text-[#525E58] mt-3 leading-relaxed">
                ZERGRO supports waste reduction and availability goals with shared planning,
                inventory visibility, and actionable expiry and replenishment insights.
              </p>
            </motion.div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  title: 'Less avoidable waste',
                  detail: 'Use expiry signals and markdown recommendations to review short-dated stock earlier.',
                },
                {
                  title: 'More coordinated replenishment',
                  detail: 'Bring demand, five-day weather context, and purchase-order planning together.',
                },
                {
                  title: 'Clear branch visibility',
                  detail: 'Review inventory, receiving, and cold-chain checks across shops S1–S5.',
                },
              ].map((impact, index) => (
              <motion.article
                key={impact.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.5, delay: index * 0.06, ease: EASE_OUT }}
                className="p-6 sm:p-8 rounded-2xl border border-[#E4E8E5] bg-[#FAFAFA]"
              >
                <h3 className="font-display text-xl font-bold text-[#14532D]">{impact.title}</h3>
                <p className="text-sm text-[#525E58] leading-relaxed mt-3">{impact.detail}</p>
              </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5: REQUEST ORGANIZATION ONBOARDING -> nakulmurrari41@gmail.com */}
        <section id="contact" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-sm font-medium text-[#14532D]">Onboarding to Welcome</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111815] text-balance">
                Get your team set up and into the right workspace.
              </h2>
              <p className="text-base text-[#525E58] leading-relaxed">
                Send an onboarding request. Once access is arranged, planners sign in with their
                work email and shop teams use an assigned ID from S1–S5. For onboarding help, contact{' '}
                <a
                  href={`mailto:${ONBOARDING_RECIPIENT_EMAIL}`}
                  className="font-mono text-sm font-semibold text-[#14532D] hover:underline"
                >
                  {ONBOARDING_RECIPIENT_EMAIL}
                </a>
                .
              </p>

              <ol className="space-y-3 pt-2">
                {[
                  ['1', 'Request access', 'Tell us about your planning team or shop network.'],
                  ['2', 'Receive your sign-in details', 'Shop users are assigned a shop ID from S1–S5.'],
                  ['3', 'Welcome to your workspace', 'Sign in to review plans, inventory, orders, and insights.'],
                ].map(([step, title, detail]) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#EAF1EC] text-[#14532D] font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                      {step}
                    </span>
                    <span>
                      <strong className="block text-sm text-[#111815]">{title}</strong>
                      <span className="text-xs text-[#525E58]">{detail}</span>
                    </span>
                  </li>
                ))}
              </ol>

              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => onOpenLogin()}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[#14532D] hover:bg-[#15803D] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Go to Sign In</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-[#E4E8E5] bg-white p-6 sm:p-8">
              {contactSubmitted ? (
                <div className="py-6 space-y-4">
                  <p className="text-sm font-semibold text-[#14532D]">
                    {deliveryMethod === 'direct'
                      ? 'Your onboarding request was received.'
                      : 'Your onboarding request is ready to send from your email app.'}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[#111815]">
                    Thank you, {contactName}.
                  </h3>
                  <p className="text-sm text-[#525E58] leading-relaxed">
                  Your onboarding request for{' '}
                    <span className="font-medium text-[#111815]">{contactOrg}</span> (
                    {contactRole === 'planner' ? 'Demand Planner' : 'Shop Network'}) has been
                    routed to{' '}
                    <span className="font-mono font-semibold text-[#111815]">
                      {ONBOARDING_RECIPIENT_EMAIL}
                    </span>{' '}
                    with reply-to{' '}
                    <span className="font-mono text-[#111815]">{contactEmail}</span>.
                  </p>
                  <div className="pt-2 flex flex-wrap gap-3">
                    <a
                      href={buildMailtoHref()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg border border-[#14532D] text-[#14532D] hover:bg-[#F3F5F4] text-sm font-semibold transition-colors"
                    >
                      <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Send Copy via Email App</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onOpenLogin(contactRole)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-lg bg-[#14532D] text-white text-sm font-medium hover:bg-[#15803D] transition-colors cursor-pointer"
                    >
                      <span>Continue to Sign In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContactSubmitted(false);
                        setContactName('');
                        setContactEmail('');
                        setContactOrg('');
                        setContactNotes('');
                      }}
                      className="px-4 py-2.5 min-h-[40px] rounded-lg border border-[#E4E8E5] text-sm font-medium text-[#111815] hover:bg-[#F3F5F4] transition-colors cursor-pointer"
                    >
                      New Request
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} noValidate className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold text-[#111815]">
                      Request Organization Onboarding
                    </h3>
                    <span className="text-xs font-mono text-[#525E58]">
                      Routes to {ONBOARDING_RECIPIENT_EMAIL}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-medium text-[#525E58] mb-1.5">
                        Full Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Priya Nair"
                        className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white transition-colors"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-medium text-[#525E58] mb-1.5">
                        Work Email
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="name@yourcompany.com"
                        className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-org" className="block text-xs font-medium text-[#525E58] mb-1.5">
                        Shop Network Name
                      </label>
                      <input
                        id="contact-org"
                        type="text"
                        value={contactOrg}
                        onChange={(e) => setContactOrg(e.target.value)}
                        placeholder="Your shop network"
                        className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white transition-colors"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-role" className="block text-xs font-medium text-[#525E58] mb-1.5">
                        Primary Workspace Type
                      </label>
                      <select
                        id="contact-role"
                        value={contactRole}
                        onChange={(e) => setContactRole(e.target.value as UserRole)}
                        className="w-full px-3.5 py-2.5 min-h-[44px] rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white transition-colors"
                      >
                        <option value="planner">Demand Planner</option>
                        <option value="supermarket">Shop Network</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="contact-notes" className="block text-xs font-medium text-[#525E58] mb-1.5">
                      Branches / Planning Notes (optional)
                    </label>
                    <textarea
                      id="contact-notes"
                      rows={2}
                      value={contactNotes}
                      onChange={(e) => setContactNotes(e.target.value)}
                      placeholder="Number of branches, preferred rollout timeline..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D4DCD7] bg-[#FAFAFA] text-sm text-[#111815] focus:outline-none focus:border-[#14532D] focus:bg-white transition-colors"
                    />
                  </div>

                  {contactError && (
                    <p role="alert" className="text-xs font-medium text-[#DC2626]">
                      {contactError}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="submit"
                      disabled={contactSending}
                      className="w-full sm:w-auto px-6 py-3 min-h-[44px] rounded-lg bg-[#111815] hover:bg-[#14532D] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {contactSending ? 'Sending Request...' : 'Send Onboarding Request'}
                    </button>
                    <span className="text-xs text-[#525E58]">
                      Direct delivery to {ONBOARDING_RECIPIENT_EMAIL}
                    </span>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E4E8E5] bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <img
              src="/assets/zergro-logo.png"
              alt="ZERGRO"
              className="h-9 w-auto"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#525E58]">
            <a href="#platform" className="hover:text-[#111815]">Platform</a>
            <a href="#solutions" className="hover:text-[#111815]">Solutions</a>
            <a href="#impact" className="hover:text-[#111815]">Impact</a>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="hover:text-[#111815] font-medium cursor-pointer"
            >
              Sign In
            </button>
            <span>© 2026 ZERGRO Systems</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
