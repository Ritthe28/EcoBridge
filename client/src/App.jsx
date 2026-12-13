import { Fragment, lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext';
import { DashboardLayout } from './components/DashboardLayout';
import { Empty } from './components/UI';
import { AboutPage, CategoriesPage, CentresPage, ContactPage, Home, LegalPage, PublicLayout, PublicRewards, PublicTracking } from './pages/Public';
import { AuthPage } from './pages/Auth';
import Overview from './pages/Overview';
import { SchedulePickup, WasteDetails, WasteForm, WasteList } from './pages/Waste';
import { PickupDetails, PickupList, ScanPickup } from './pages/Pickups';
import { RecyclingDetail, RecyclingList } from './pages/Recycling';
import { CertificateDetail, Certificates, FeedbackList, Notifications, Profile, SupportDetail, SupportForm, SupportList } from './pages/Community';
import { Redemptions, RewardsPage, TransactionDetails, Transactions, WalletPage } from './pages/Wallet';
import { AccountDetail, Accounts, CatalogueAdmin, ManageCentres, MyCentre, Settings } from './pages/Admin';

const Impact = lazy(() => import('./pages/Impact'));

const common = [
  ['profile', <Profile />], ['notifications', <Notifications />], ['pickups/:id', <PickupDetails />]
];

const pages = {
  customer: [
    ['waste', <WasteList />], ['waste/new', <WasteForm />], ['waste/:id', <WasteDetails />], ['waste/:id/edit', <WasteForm edit />],
    ['schedule', <SchedulePickup />], ['pickups', <PickupList />], ['tracking', <PickupList title="Track Waste" track />],
    ['wallet', <WalletPage />], ['rewards', <RewardsPage />], ['transactions', <Transactions />], ['transactions/:id', <TransactionDetails />], ['redemptions', <Redemptions />],
    ['impact', <Impact />], ['certificates', <Certificates />], ['certificates/:id', <CertificateDetail />],
    ['support', <SupportList />], ['support/new', <SupportForm />], ['support/:id', <SupportDetail />]
  ],
  collector: [
    ['pickups', <PickupList title="Assigned Pickups" />], ['scheduled', <PickupList title="Scheduled Pickups" section="scheduled" />],
    ['active', <PickupList title="Active Pickups" section="active" />], ['completed', <PickupList title="Completed Pickups" section="completed" />],
    ['deliveries', <PickupList title="Delivery History" section="delivered" />], ['scan', <ScanPickup />]
  ],
  recycler: [
    ['incoming', <PickupList title="Incoming Waste" section="incoming" />], ['received', <RecyclingList title="Received Waste" status="Received" />],
    ['queue', <RecyclingList title="Recycling Queue" status="In Progress" />], ['completed', <RecyclingList title="Completed Recycling" status="Completed" />],
    ['records/:id', <RecyclingDetail />], ['reports', <Impact />], ['scan', <ScanPickup />], ['centre', <MyCentre />]
  ],
  admin: [
    ['customers', <Accounts role="customer" />], ['collectors', <Accounts role="collector" />], ['recyclers', <Accounts role="recycler" />], ['users/:id', <AccountDetail />],
    ['centres', <ManageCentres />], ['categories', <CatalogueAdmin />], ['waste', <WasteList admin />], ['waste/:id', <WasteDetails admin />],
    ['pickups', <PickupList title="Pickup Requests" />], ['assign', <PickupList title="Assign Collectors" assign />],
    ['records', <RecyclingList title="Recycling Records" admin />], ['records/:id', <RecyclingDetail admin />], ['rewards', <CatalogueAdmin rewards />],
    ['transactions', <Transactions admin />], ['redemptions', <Redemptions admin />], ['reports', <Impact />],
    ['support', <SupportList admin />], ['support/:id', <SupportDetail admin />], ['feedback', <FeedbackList />], ['settings', <Settings />]
  ]
};

function DashboardRedirect() {
  const { user, authLoading } = useApp();
  if (authLoading) return <Empty>Checking your session…</Empty>;
  return <Navigate to={user ? '/app/' + user.role : '/login'} replace />;
}

function NotFound() {
  return <div className="site-shell public-section"><h1 className="text-3xl">Page not found</h1><p className="my-4">Check the address or return to EcoBridge.</p><Link className="button button-primary" to="/">Go to homepage</Link></div>;
}

export default function App() {
  return <Suspense fallback={<Empty>Loading…</Empty>}><Routes>
    <Route element={<PublicLayout />}>
      <Route index element={<Home />} />
      <Route path="about" element={<AboutPage />} />
      <Route path="categories" element={<CategoriesPage />} />
      <Route path="centres" element={<CentresPage />} />
      <Route path="rewards" element={<PublicRewards />} />
      <Route path="contact" element={<ContactPage />} />
      <Route path="track/:trackingId?" element={<PublicTracking />} />
      <Route path="verify/:certificateId?" element={<PublicTracking certificate />} />
      <Route path="privacy" element={<LegalPage privacy />} />
      <Route path="terms" element={<LegalPage />} />
      <Route path="login" element={<AuthPage key="login" />} />
      <Route path="register" element={<AuthPage key="register" register />} />
      <Route path="*" element={<NotFound />} />
    </Route>
    <Route path="app" element={<DashboardRedirect />} />
    {Object.entries(pages).map(([role, routes]) => <Route key={role} path={'app/' + role} element={<DashboardLayout role={role} />}>
      <Route index element={<Overview />} />
      {[...common, ...routes].map(([path, element]) => <Route key={path} path={path} element={<Fragment key={role + '/' + path}>{element}</Fragment>} />)}
      <Route path="*" element={<NotFound />} />
    </Route>)}
  </Routes></Suspense>;
}
