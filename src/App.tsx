import React, { useState, useEffect, useRef } from 'react';
import { readMarketingView, marketingNavigationPath } from './lib/viewNavigation';
import {mayLeaveCampaignDrafts} from './lib/unsavedDraft';
import {
  Business,
  User,
  Post,
  Campaign,
  SocialAccount,
  GeneratedImage,
  AuditLog,
  Invoice,
  SocialPlatform,
  CreditBalance,
  AIBusinessBrain,
  MarketingScoreData,
  WeeklyHealthReport,
  CustomerReview,
  Competitor,
  CaribbeanEvent,
  UtmTrackingParams,
  InAppNotification,
  NotificationCategory,
  PostDelivery
} from './types';
import {
  INITIAL_BUSINESSES,
  INITIAL_USERS,
  INITIAL_POSTS,
  INITIAL_CAMPAIGNS,
  INITIAL_SOCIAL_ACCOUNTS,
  INITIAL_AUDIT_LOGS,
  INITIAL_INVOICES,
  DEFAULT_BUSINESS_BRAIN as INITIAL_BUSINESS_BRAIN,
  DEFAULT_MARKETING_SCORE as INITIAL_MARKETING_SCORE,
  DEFAULT_WEEKLY_HEALTH_REPORT as INITIAL_WEEKLY_HEALTH_REPORT,
  INITIAL_REVIEWS,
  INITIAL_COMPETITORS,
  CARIBBEAN_CALENDAR_EVENTS as INITIAL_CARIBBEAN_EVENTS
} from './lib/constants';

import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { DashboardView } from './components/DashboardView';
import { BusinessProfileBuilder } from './components/BusinessProfileBuilder';
import { PublicBusinessProfile } from './components/PublicBusinessProfile';
import { AiContentGenerator } from './components/AiContentGenerator';
import { AiImageGenerator } from './components/AiImageGenerator';
import { ContentCalendar } from './components/ContentCalendar';
import { CampaignBuilder } from './components/CampaignBuilder';
import { AgentDraftsView } from './components/AgentDraftsView';
import { SocialAccountsManager } from './components/SocialAccountsManager';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { AdminPortal } from './components/AdminPortal';
import { AuthModal } from './components/AuthModal';

import { AiBrainView } from './components/AiBrainView';
import { AiReviewAssistantView } from './components/AiReviewAssistantView';
import { CompetitorIntelligenceView } from './components/CompetitorIntelligenceView';
import { AiBrandKitView } from './components/AiBrandKitView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { CustomerPipelineView } from './components/CustomerPipelineView';
import { OneIdeaCampaignView } from './components/OneIdeaCampaignView';
import { MyMarketingSkillView } from './components/MyMarketingSkillView';
import { CampaignStudioView } from './components/CampaignStudioView';
import { StudioApprovalsView } from './components/StudioApprovalsView';
import type { CampaignOutcome } from './lib/campaignAttribution';
import { prepareCampaignContent, type CampaignContentHandoff } from './lib/campaignHandoff';
import { CustomerInquiry } from './types';

export type ViewType =
  | 'landing'
  | 'dashboard'
  | 'customers'
  | 'one-idea-campaign'
  | 'ai_brain'
  | 'my-marketing-skill'
  | 'studio'
  | 'studio-approvals'
  | 'ai-assistant'
  | 'ai-image'
  | 'reviews'
  | 'competitors'
  | 'brand_kit'
  | 'profile-builder'
  | 'public_storefront'
  | 'calendar'
  | 'campaigns'
  | 'agent-drafts'
  | 'social-channels'
  | 'analytics'
  | 'billing'
  | 'admin-portal'
  | 'admin';

export default function App() {
  const [skillHasUnsavedEdits,setSkillHasUnsavedEdits]=useState(false);
  const [contentHandoff, setContentHandoff] = useState<CampaignContentHandoff | null>(null);
  const [quickContentPrompt, setQuickContentPrompt] = useState('');
  const [currentView, setCurrentViewState] = useState<ViewType>(() =>
    typeof window === 'undefined' ? 'dashboard' : readMarketingView(window.location.search)
  );
  const [historyRevision,setHistoryRevision]=useState(0);
  const lastNavigation=useRef(window.location.pathname+window.location.search+window.location.hash);
  const mayLeaveCurrentView=()=>mayLeaveCampaignDrafts()&&
    (currentView!=='my-marketing-skill'||!skillHasUnsavedEdits||window.confirm('You have unsaved personal skill edits. Leave without saving?'));
  const setCurrentView=(next:ViewType)=>{
    if(next===currentView)return;
    if(!mayLeaveCurrentView())return;
    const path=marketingNavigationPath(window.location.href,next);
    window.history.pushState({},'',path);lastNavigation.current=path;
    setCurrentViewState(next);
  };
  const [currency, setCurrency] = useState<'XCD' | 'USD'>('XCD');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return window.localStorage.getItem('v79-marketing-theme') === 'light' ? 'light' : 'dark'; }
    catch { return 'dark'; }
  });
  useEffect(() => { try { window.localStorage.setItem('v79-marketing-theme', theme); } catch {} }, [theme]);
  const [sessionState, setSessionState] = useState<'loading' | 'authenticated' | 'unauthenticated' | 'unavailable'>('loading');

  const [workspaceDataError,setWorkspaceDataError]=useState(false);
  // Keep the current workspace page shareable and stable across reloads.
  // Do not write the URL until the user session is verified.
  useEffect(() => {
    if (sessionState !== 'authenticated') return;
    const path = marketingNavigationPath(window.location.href, currentView);
    if (path !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, '', path);
    }
    lastNavigation.current=path;
  }, [currentView, sessionState]);
  useEffect(()=>{
    if(sessionState!=='authenticated')return;
    const record=()=>{lastNavigation.current=window.location.pathname+window.location.search+window.location.hash;};
    const pop=()=>{
      if(!mayLeaveCurrentView()){window.history.replaceState({},'',lastNavigation.current);return;}
      const next=readMarketingView(window.location.search);
      setCurrentViewState(next);setContentHandoff(null);setHistoryRevision(n=>n+1);record();
    };
    window.addEventListener('popstate',pop);window.addEventListener('v79:marketing-navigation',record);
    return()=>{window.removeEventListener('popstate',pop);window.removeEventListener('v79:marketing-navigation',record);};
  },[currentView,sessionState,skillHasUnsavedEdits]);

  // A campaign handoff only applies while explicitly working in the content creator.
  // Leaving it never leaves a hidden campaign association on a later unrelated post.
  useEffect(() => {
    if (currentView !== 'ai-assistant') setContentHandoff(null);
  }, [currentView]);

  // UTM Parameter Tracking State
  const [utmParams, setUtmParams] = useState<UtmTrackingParams | null>(() => {
    if (typeof window === 'undefined') return null;
    const urlParams = new URLSearchParams(window.location.search);
    const source = urlParams.get('utm_source');
    const medium = urlParams.get('utm_medium');
    const campaign = urlParams.get('utm_campaign');
    const term = urlParams.get('utm_term');
    const content = urlParams.get('utm_content');

    if (source || medium || campaign || term || content) {
      return {
        source: source || undefined,
        medium: medium || undefined,
        campaign: campaign || undefined,
        term: term || undefined,
        content: content || undefined,
        capturedAt: new Date().toISOString(),
      };
    }
    return null;
  });

  // Handle Signup / Get Started action from Landing Page with UTM attribution logging
  const handleGetStartedFromLanding = () => {
    if (utmParams && (utmParams.source || utmParams.campaign)) {
      const newLog: AuditLog = {
        id: `al-utm-${Date.now()}`,
        businessId: currentBusiness.id,
        userId: currentUser.id,
        userName: currentUser.name,
        action: 'UTM_CAMPAIGN_ATTRIBUTION',
        details: `User launched workspace attributed to campaign: source=${utmParams.source || 'direct'}, medium=${utmParams.medium || 'organic'}, campaign=${utmParams.campaign || 'default'}`,
        ipAddress: 'browser',
        timestamp: new Date().toISOString(),
      };
      setAuditLogs((prev) => [newLog, ...prev]);
    }
    setCurrentView('dashboard');
  };

  // Application Data States
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([]);
  const [postDeliveries, setPostDeliveries] = useState<PostDelivery[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  // New V79 AI Platform States
  const [creditBalance, setCreditBalance] = useState<CreditBalance|null>(null);
  const [aiBrain, setAiBrain] = useState<AIBusinessBrain>(INITIAL_BUSINESS_BRAIN);
  const [marketingScore, setMarketingScore] = useState<MarketingScoreData>(INITIAL_MARKETING_SCORE);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyHealthReport>(INITIAL_WEEKLY_HEALTH_REPORT);
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [caribbeanEvents, setCaribbeanEvents] = useState<CaribbeanEvent[]>(INITIAL_CARIBBEAN_EVENTS);

  // In-App Notification State
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);

  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleClearNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const [currentBusiness, setCurrentBusiness] = useState<Business>(INITIAL_BUSINESSES[0]);
  const [currentUser, setCurrentUser] = useState<User>(INITIAL_USERS[0]);
  const [showAuthModal, setShowAuthModal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadSession() {
      try {
        const sessionResponse = await fetch('/api/auth/me', { credentials: 'same-origin',signal:AbortSignal.timeout(15000) });
        if (!sessionResponse.ok) {
          if (!cancelled) {
            if(sessionResponse.status===401||sessionResponse.status===403){
              setSessionState('unauthenticated');
              window.location.replace(window.location.pathname === "/" && !window.location.search && !window.location.hash ? "/brand/official/v1/public-preview-v1.html" : "/api/platform/start");
            }else setSessionState('unavailable');
          }
          return;
        }
        const session = await sessionResponse.json();
        if (cancelled) return;
        if (!session?.user || !session?.business) {setSessionState('unavailable');return;}
        setCurrentUser(session.user);
        setCurrentBusiness(session.business);
        setUsers([session.user]);
        setBusinesses([session.business]);
        setCreditBalance(null);
        setSessionState('authenticated');
        const requests=[
          ['/api/posts','posts',setPosts],
          ['/api/customers','customers',setCustomers],
          ['/api/credits/balance','balance',setCreditBalance],
          ['/api/campaigns','campaigns',setCampaigns],
          ['/api/social-accounts','socialAccounts',setSocialAccounts],
          ['/api/brain','brain',setAiBrain],
          ['/api/assets','assets',setGeneratedImages],
          ['/api/competitors','competitors',setCompetitors],
          ['/api/post-deliveries','deliveries',setPostDeliveries],
          ['/api/campaigns/outcomes','outcomes',setCampaignOutcomes],
        ] as const;
        const results=await Promise.allSettled(requests.map(async ([url,key,setter])=>{
          const response=await fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(15000)});
          if(!response.ok)throw Error('Workspace data unavailable');
          const body=await response.json();
          if(body[key]===undefined||body[key]===null)throw Error('Workspace data unavailable');
          if(!cancelled)(setter as (v:any)=>void)(body[key]);
        }));
        if(!cancelled)setWorkspaceDataError(results.some(r=>r.status==='rejected'));
      } catch {
        if (!cancelled) setSessionState('unavailable');
      }
    }
    void loadSession();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const refreshCredits = () => {
      void fetch('/api/credits/balance', { credentials:'same-origin' })
        .then(async response => {
          if (!response.ok) {setCreditBalance(null);return;}
          const body = await response.json().catch(() => ({}));
          setCreditBalance(body.balance||null);
        })
        .catch(() => setCreditBalance(null));
    };
    window.addEventListener('v79:credits-updated', refreshCredits);
    return () => window.removeEventListener('v79:credits-updated', refreshCredits);
  }, []);

  useEffect(() => {
    if (sessionState !== 'authenticated') return;
    let cancelled = false;
    let refreshing=false;
    const refreshDeliveries = async () => {
      if(refreshing||document.visibilityState==='hidden')return;
      refreshing=true;
      try{
        const results=await Promise.allSettled(['/api/posts','/api/post-deliveries'].map(async path=>{
          const response=await fetch(path,{credentials:'same-origin',signal:AbortSignal.timeout(10000)});
          if(!response.ok)throw Error('Marketing status unavailable');return response.json();
        }));
        if(!cancelled){
          if(results[0].status==='fulfilled')setPosts(results[0].value.posts||[]);
          if(results[1].status==='fulfilled')setPostDeliveries(results[1].value.deliveries||[]);
        }
      }finally{refreshing=false;}
    };
    const handler = () => {void refreshDeliveries();};
    window.addEventListener('v79:deliveries-updated', handler);
    const interval = window.setInterval(()=>void refreshDeliveries(), 20_000);
    return () => {
      cancelled = true;
      window.removeEventListener('v79:deliveries-updated', handler);
      window.clearInterval(interval);
    };
  }, [sessionState]);

  // Growth Platform Customers CRM State
  const [customers, setCustomers] = useState<CustomerInquiry[]>([]);
  const [campaignOutcomes, setCampaignOutcomes] = useState<CampaignOutcome[] | null>(null);
  const refreshCampaignOutcomes = async () => {
    try {
      const response=await fetch('/api/campaigns/outcomes',{credentials:'same-origin'});
      if (!response.ok) {setCampaignOutcomes(null);return;}
      const data=await response.json();
      setCampaignOutcomes(Array.isArray(data.outcomes) ? data.outcomes : null);
    } catch {
      setCampaignOutcomes(null);
    }
  };

  // Sync selected business when user changes
  const handleSelectUser = (user: User) => {
    if(user.id===currentUser.id||!mayLeaveCurrentView())return;
    setCurrentUser(user);
    const bus = businesses.find((b) => b.id === user.businessId);
    if (bus) {
      setCurrentBusiness(bus);
    }
    if (currentView !== 'admin-portal' && currentView !== 'admin') {
      setCurrentViewState('dashboard');
    }
  };

  const handleUpdateBusiness = async (updated: Business): Promise<void> => {
    const editableProfile = {
      name: updated.name,
      slug: updated.slug,
      logoUrl: updated.logoUrl,
      coverImageUrl: updated.coverImageUrl,
      industry: updated.industry,
      description: updated.description,
      location: updated.location,
      phone: updated.phone,
      email: updated.email,
      website: updated.website,
      whatsapp: updated.whatsapp,
      openingHours: updated.openingHours,
      products: updated.products,
      services: updated.services,
      brandProfile: updated.brandProfile,
    };
    const response = await fetch(`/api/businesses/${encodeURIComponent(updated.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editableProfile),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.business) {
      throw new Error(body.error || 'Could not save business profile.');
    }
    const saved: Business = {
      ...updated,
      ...body.business,
      logoUrl: body.business.logoUrl ?? updated.logoUrl,
      coverImageUrl: body.business.coverImageUrl ?? updated.coverImageUrl,
      openingHours: body.business.openingHours ?? updated.openingHours,
      products: body.business.products ?? updated.products,
      services: body.business.services ?? updated.services,
      brandProfile: body.business.brandProfile ?? updated.brandProfile,
      plan: body.business.plan ?? updated.plan,
    };
    setCurrentBusiness(saved);
    setBusinesses((items) => items.map((b) => (b.id === saved.id ? saved : b)));
  };

  const handlePrepareCampaignStep = (campaign: Campaign, step: Campaign['steps'][number]) => {
    try {
      const prepared = prepareCampaignContent(campaign, step, currentBusiness.id);
      setContentHandoff(prepared);
      setQuickContentPrompt('');
      setCurrentView('ai-assistant');
    } catch (error) {
      console.error('Could not prepare this campaign step:', error);
    }
  };

  const handleSchedulePost = async (newPost: Partial<Post>): Promise<void> => {
      const response = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessId: currentBusiness.id,
          title: newPost.title || 'New marketing post',
          content: newPost.content || {},
          mediaUrls: (newPost.mediaUrls || []).filter(Boolean),
          scheduledFor: newPost.scheduledFor || new Date().toISOString(),
          campaignId: newPost.campaignId,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Could not schedule the post.');
      if (body.post) setPosts((items) => [body.post, ...items.filter((item) => item.id !== body.post.id)]);
  };

  const handleCreateCampaign = async (newCamp: Campaign): Promise<Campaign> => {
    const response = await fetch('/api/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name:newCamp.name,
        objective:newCamp.objective,
        startDate:newCamp.startDate,
        endDate:newCamp.endDate,
        status:newCamp.status,
        steps:newCamp.steps,
        aiPlanGenerated:newCamp.aiPlanGenerated,
        expectedSkillDigest:newCamp.skillDigest,
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.campaign) throw new Error(body.error || 'Could not create campaign.');
    setCampaigns((items) => [body.campaign, ...items.filter((item) => item.id !== body.campaign.id)]);
    void refreshCampaignOutcomes();
    return body.campaign as Campaign;
  };

  const handleSaveImageToLibrary = async (generationToken: string): Promise<GeneratedImage> => {
    const response = await fetch('/api/assets', {
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({generationToken}),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.asset) throw new Error(body.error || 'Could not save media asset.');
    setGeneratedImages(items => [body.asset,...items.filter(item=>item.id!==body.asset.id)]);
    return body.asset as GeneratedImage;
  };

  const handleDisconnectChannel = async (id: string): Promise<void> => {
    const response = await fetch(`/api/social-accounts/${encodeURIComponent(id)}`, {
      method:'DELETE',
      credentials:'same-origin',
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Could not disconnect this provider.');
    setSocialAccounts(items => items.filter(item => item.id !== id));
  };

  const handleRetryDelivery = async (delivery: PostDelivery): Promise<void> => {
    const response = await fetch(
      `/api/post-deliveries/${encodeURIComponent(delivery.postId)}/${encodeURIComponent(delivery.platform)}/retry`,
      { method:'POST', credentials:'same-origin' }
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Could not retry this provider delivery.');
    setPostDeliveries(items => items.map(item =>
      item.postId === delivery.postId && item.platform === delivery.platform
        ? { ...item, status:'QUEUED', attempts:0, lastError:undefined, providerPostId:undefined, publishedAt:undefined, updatedAt:body.updatedAt || new Date().toISOString() }
        : item
    ));
  };

  if (sessionState === 'loading') {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-950 text-slate-300">
        <div className="text-center">
          <div className="text-lg font-semibold text-white">V79 Marketing</div>
          <div className="mt-2 text-sm">Checking your V79 Hub access…</div>
        </div>
      </div>
    );
  }

  if (sessionState === 'unavailable') return <main className="min-h-screen grid place-items-center bg-slate-950 text-white"><section className="text-center p-6"><h1 className="text-xl font-bold">V79 Marketing temporarily unavailable</h1><p className="mt-2">Your Hub access could not be verified. Please retry.</p><button onClick={()=>window.location.reload()} className="mt-4 rounded-lg bg-cyan-300 text-slate-950 px-4 py-2">Retry</button></section></main>;

  if (sessionState === 'unauthenticated') {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 px-6 text-white">
        <section className="max-w-lg rounded-3xl border border-white/10 bg-white/[0.05] p-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-cyan-300 font-black text-slate-950">V79</div>
          <h1 className="mt-6 text-3xl font-semibold">V79 Marketing is part of V79 Hub</h1>
          <p className="mt-4 text-sm leading-6 text-slate-300">
            Business workspaces are created and authorised by V79 Hub. Sign in there to open the Marketing workspace included with your subscription.
          </p>
          <button onClick={() => window.location.assign('/api/platform/start')} className="mt-7 rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950">
            Continue with V79 Hub
          </button>
          <div className="mt-6 flex items-center justify-center gap-4 text-xs text-slate-400">
            <a href="https://v79sl.com/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">Privacy Policy</a>
            <a href="https://v79sl.com/terms" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">Terms of Service</a>
          </div>
        </section>
      </main>
    );
  }

  // Dedicated full screen render for Public Business Storefront
  if (currentView === 'public_storefront') {
    return (
      <PublicBusinessProfile
        business={currentBusiness}
        onBackToApp={() => setCurrentView('dashboard')}
      />
    );
  }

  return (
    <div data-theme={theme} className={`v79-marketing-app min-h-screen font-sans flex flex-col ${theme === 'light' ? 'v79-light-workspace' : 'bg-[#07111f] text-slate-100'}`}>
      {/* Primary Top Navigation */}
      <Navbar
        currentUser={currentUser}
        onSwitchUser={handleSelectUser}
        users={users}
        currentBusiness={currentBusiness}
        creditBalance={creditBalance}
        activeTab={currentView}
        setActiveTab={(tab) => setCurrentView(tab as ViewType)}
        currency={currency}
        setCurrency={setCurrency}
        theme={theme}
        onToggleTheme={() => setTheme(previous => previous === 'dark' ? 'light' : 'dark')}
        onOpenAuth={() => window.location.assign('/api/platform/hub')}
        onViewPublicProfile={() => setCurrentView('public_storefront')}
        onOpenCreditStore={() => window.location.assign('/api/platform/hub')}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onClearNotification={handleClearNotification}
      />

      {/* Main App Canvas Body */}
      <main data-view={currentView} className="v79-workspace flex-1 max-w-[1540px] w-full mx-auto px-4 sm:px-5 xl:px-7 pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-5">
        {workspaceDataError&&<div role="status" className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">Some workspace data is unavailable. <button className="underline" onClick={()=>window.location.reload()}>Retry loading</button></div>}
        {currentView === 'landing' && (
          <LandingPage
            onStartDemo={handleGetStartedFromLanding}
            currency={currency}
            onViewPricing={() => setCurrentView('billing')}
            utmParams={utmParams}
          />
        )}

        {currentView === 'dashboard' && (
          <DashboardView
            currentBusiness={currentBusiness}
            posts={posts}
            socialAccounts={socialAccounts}
            currentUser={currentUser}
            usageLimits={{
              businessId: currentBusiness.id,
              aiPostsUsed: posts.length,
              aiPostsLimit: 0,
              aiImagesUsed: generatedImages.length,
              aiImagesLimit: 0,
              socialAccountsConnected: socialAccounts.filter(account => account.connected).length,
              socialAccountsLimit: 0,
            } as any}
            onNavigate={(tab) => setCurrentView(tab as ViewType)}
            onQuickGenerate={(prompt) => {
              setContentHandoff(null);
              setQuickContentPrompt(prompt);
              setCurrentView('ai-assistant');
            }}
            onViewPublicProfile={() => setCurrentView('public_storefront')}
            currency={currency}
          />
        )}

        {currentView === 'customers' && (
          <CustomerPipelineView
            business={currentBusiness}
            customers={customers}
            campaigns={campaigns}
            onAddCustomer={async (newCust) => {
              const response=await fetch('/api/customers',{
                method:'POST',
                headers:{'Content-Type':'application/json'},
                body:JSON.stringify({
                  name:newCust.name,phone:newCust.phone,email:newCust.email,
                  channel:newCust.channel,status:newCust.status,campaignId:newCust.campaignId
                }),
              });
              const body=await response.json().catch(()=>({}));
              if(!response.ok || !body.customer) throw new Error(body.error || 'Could not save customer enquiry.');
              setCustomers(items=>[body.customer,...items]);
              await refreshCampaignOutcomes();
            }}
            onUpdateCustomerStatus={async (id,status) => {
              const response=await fetch('/api/customers/'+encodeURIComponent(id)+'/status',{
                method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})
              });
              if(!response.ok)throw Error('Customer status could not be updated.');
              setCustomers(items=>items.map(c=>c.id===id?{...c,status}:c));
              await refreshCampaignOutcomes();
            }}
          />
        )}

        {currentView === 'one-idea-campaign' && (
          <OneIdeaCampaignView
            key={currentBusiness.id+":"+currentUser.id}
            business={currentBusiness}
            onCreateCampaign={handleCreateCampaign}
            onViewPlans={() => setCurrentView('campaigns')}
          />
        )}

        {currentView === 'my-marketing-skill' && <MyMarketingSkillView onUnsavedChange={setSkillHasUnsavedEdits} />}
        {currentView === 'studio' && <React.Fragment key={currentBusiness.id+":"+currentUser.id}><CampaignStudioView business={currentBusiness} onCreateCampaign={handleCreateCampaign} /></React.Fragment>}
        {currentView === 'studio-approvals' && <StudioApprovalsView />}

        {currentView === 'ai_brain' && (
          <AiBrainView
            business={currentBusiness}
            brain={aiBrain}
            onUpdateBrain={setAiBrain}
          />
        )}

        {currentView === 'profile-builder' && (
          <BusinessProfileBuilder
            business={currentBusiness}
            onUpdateBusiness={handleUpdateBusiness}
            onViewPublicProfile={() => setCurrentView('public_storefront')}
          />
        )}

        {currentView === 'ai-assistant' && (
          <AiContentGenerator
            business={currentBusiness}
            socialAccounts={socialAccounts}
            onSchedulePost={handleSchedulePost}
            initialPrompt={contentHandoff?.prompt || quickContentPrompt}
            initialTitle={contentHandoff?.title}
            campaignContext={contentHandoff}
          />
        )}

        {currentView === 'ai-image' && (
          <AiImageGenerator
            key={currentBusiness.id+":"+currentUser.id}
            business={currentBusiness}
            onSaveToLibrary={handleSaveImageToLibrary}
          />
        )}

        {currentView === 'reviews' && (
          <AiReviewAssistantView
            reviews={reviews}
            business={currentBusiness}
            onUpdateReviews={setReviews}
            onConvertToSocialPost={(rev) => {
              setCurrentView('ai-image');
            }}
          />
        )}

        {currentView === 'competitors' && (
          <CompetitorIntelligenceView
            competitors={competitors}
            business={currentBusiness}
            onUpdateCompetitors={setCompetitors}
            onGenerateCounterCampaign={(opp) => {
              setCurrentView('campaigns');
            }}
          />
        )}

        {currentView === 'brand_kit' && (
          <AiBrandKitView
            business={currentBusiness}
            onUpdateBusinessBrand={(b) => {
              void handleUpdateBusiness({ ...currentBusiness, brandProfile: b })
                .catch((error) => console.error('Brand profile save failed:', error));
            }}
          />
        )}

        {currentView === 'calendar' && (
          <ContentCalendar
            posts={posts}
            deliveries={postDeliveries}
            onRetryDelivery={handleRetryDelivery}
            onSelectPost={() => {}}
            onCreateNewPost={() => setCurrentView('ai-assistant')}
          />
        )}

        {currentView === 'campaigns' && (
          <CampaignBuilder
            key={currentBusiness.id+":"+currentUser.id+":"+historyRevision}
            business={currentBusiness}
            campaigns={campaigns}
            outcomes={campaignOutcomes}
            posts={posts}
            onCreateNewPlan={() => setCurrentView('one-idea-campaign')}
            onPrepareStep={handlePrepareCampaignStep}
            onRegeneratedCampaign={campaign=>setCampaigns(items=>[campaign,...items])}
          />
        )}

        {currentView === 'agent-drafts' && <AgentDraftsView />}

        {currentView === 'social-channels' && (
          <SocialAccountsManager
            socialAccounts={socialAccounts}
            onDisconnectChannel={handleDisconnectChannel}
          />
        )}

        {currentView === 'analytics' && (
          <AnalyticsDashboard
            business={currentBusiness}
            posts={posts}
            currency={currency}
          />
        )}

        {currentView === 'billing' && (
          <section className="rounded-[22px] border border-[#1a3854] bg-[#091728] p-5 sm:p-8">
            <h2 className="text-2xl font-semibold text-white">Subscription managed in V79 Hub</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">
              Your V79 plan, product access and future AI usage add-ons are controlled centrally so you never pay separately inside each app.
            </p>
            <button onClick={() => window.location.assign('/api/platform/hub')} className="mt-6 rounded-xl border border-[#0A86FF]/30 bg-[#0A86FF]/10 px-5 py-3 text-sm font-semibold text-[#74d0ff] hover:bg-[#0A86FF]/18">
              Open V79 Hub
            </button>
          </section>
        )}

        {(currentView === 'admin-portal' || currentView === 'admin') && currentUser.role === 'PLATFORM_ADMIN' && (
          <AdminPortal
            businesses={businesses}
            users={users}
            auditLogs={auditLogs}
            invoices={invoices}
            currency={currency}
            onExitAdmin={() => setCurrentView('dashboard')}
          />
        )}
      </main>

      {/* Status Bar / Footer */}
      <footer className="mt-auto border-t border-[#17324d] bg-[#06101d] px-5 sm:px-8 py-3 text-[10px] font-bold text-slate-600 hidden md:flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-slate-500">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            V79 AI Engine Online
          </span>
          <span>|</span>
          <span className="text-slate-500">Credits Remaining: {creditBalance?Math.max(0, creditBalance.monthlyAllowance + creditBalance.purchasedCredits + creditBalance.bonusCredits - creditBalance.usedCredits).toLocaleString():"Unavailable"}</span>
        </div>
        <div className="text-slate-400 flex flex-wrap items-center justify-end gap-2">
          <span>V79 Digital Marketing v3.0</span>
          <span>•</span>
          <a href="https://v79sl.com/privacy" target="_blank" rel="noopener noreferrer" className="text-slate-500 hover:text-slate-300 underline font-bold transition-colors">
            Privacy
          </a>
          <span>•</span>
          <a href="https://v79sl.com/terms" target="_blank" rel="noopener noreferrer" className="text-slate-500 hover:text-slate-300 underline font-bold transition-colors">
            Terms
          </a>
          <span>•</span>
          <button onClick={() => window.location.assign('/api/platform/hub')} className="text-slate-500 hover:text-blue-600 underline font-bold transition-colors cursor-pointer">
            Back to Hub
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Touch Navigation */}
      <MobileBottomNav
        activeTab={currentView}
        setActiveTab={(tab) => setCurrentView(tab as ViewType)}
      />
    </div>
  );
}