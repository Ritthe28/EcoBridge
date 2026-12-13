import { Link } from 'react-router-dom';
import { Award, CalendarDays, CircleCheck, ClipboardList, Factory, Gift, Leaf, Package, PackagePlus, Recycle, Truck, Users, Wallet } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataState, formatDate, formatNumber, Header, Panel, Stats, Table, useData } from '../components/UI';
import { PickupTable } from './Pickups';

const customerStats = [
  ['Registered waste items', 'waste', Package], ['Open pickups', 'pending', CalendarDays], ['Completed pickups', 'completed', CircleCheck],
  ['Waste recycled', 'weight', Recycle, ' kg'], ['Lifetime points earned', 'totalEarned', Gift], ['Available wallet balance', 'balance', Wallet, ' pts']
];
const collectorStats = [
  ['Assigned pickups', 'assigned', ClipboardList], ['Awaiting confirmation', 'pending', CalendarDays], ['Scheduled today', 'today', Truck], ['Completed pickups', 'completed', CircleCheck], ['Collected waste', 'weight', Package, ' kg']
];
const recyclerStats = [
  ['Received pickups', 'received', Package], ['Awaiting recycling', 'pending', ClipboardList], ['Recycling in progress', 'progress', Recycle], ['Completed records', 'completed', CircleCheck], ['Recycled weight', 'weight', Leaf, ' kg']
];
const adminStats = [
  ['Customers', 'customers', Users], ['Collectors', 'collectors', Truck], ['Recyclers', 'recyclers', Recycle], ['Recycling centres', 'centres', Factory],
  ['Waste registrations', 'waste', Package], ['Pending pickups', 'pending', CalendarDays], ['Active pickups', 'active', ClipboardList], ['Completed pickups', 'completed', CircleCheck],
  ['Waste collected', 'collectedWeight', Truck, ' kg'], ['Waste recycled', 'weight', Leaf, ' kg'], ['Points distributed', 'points', Gift], ['Points redeemed', 'redeemed', Wallet]
];
const configurations = { customer: customerStats, collector: collectorStats, recycler: recyclerStats, admin: adminStats };

export function Badges({ badges }) {
  return <div className="badge-grid">{badges.map(badge => <article key={badge.name} className={'achievement ' + (badge.earned ? 'earned' : '')}>
    <Award size={25} /><div><h3>{badge.name}</h3><p>{badge.requirement}</p><span>{badge.earned ? 'Earned' : 'Upcoming'}</span></div>
  </article>)}</div>;
}

export function TransactionTable({ items }) {
  return <Table items={items} columns={[
    ['Transaction', 'description'], ['Type', 'transactionType'],
    ['Points', item => (item.direction === 'credit' ? '+' : '−') + formatNumber(item.points)], ['Date', item => formatDate(item.createdAt)]
  ]} empty="No wallet transactions yet." />;
}

export default function Overview() {
  const { user } = useApp();
  const role = user.role;
  const data = useData('/' + role + '/dashboard');
  const badges = useData(role === 'customer' ? '/customer/impact' : null);

  return <>
    <Header title={role === 'customer' ? 'Welcome, ' + user.name.split(' ')[0] : 'Dashboard'} description={
      { customer: 'Your electronic waste, pickups and rewards at a glance.', collector: 'Check assignments and keep collection records up to date.', recycler: 'Review receipt and recycling activity at your centre.', admin: 'Review EcoBridge activity across all workspaces.' }[role]
    }>
      {role === 'customer' && <Link className="button button-primary" to="/app/customer/waste/new"><PackagePlus size={18} /> Register E-Waste</Link>}
      {role === 'collector' && <Link className="button button-primary" to="/app/collector/pickups">View assigned pickups</Link>}
      {role === 'recycler' && <Link className="button button-primary" to="/app/recycler/incoming">View incoming waste</Link>}
      {role === 'admin' && <Link className="button button-primary" to="/app/admin/reports">View reports</Link>}
    </Header>
    <DataState resource={data}>{summary => <>
      <Stats items={configurations[role].map(([label, key, Icon, suffix]) => [label, summary[key], Icon, suffix])} />
      {summary.recentPickups && <Panel title="Recent pickups"><PickupTable items={summary.recentPickups} role={role} compact /></Panel>}
      {role === 'customer' && <>
        <div className="dashboard-grid">
          <Panel title="Recent wallet activity"><TransactionTable items={summary.recentTransactions} /></Panel>
          <Panel title="Recently recycled"><Table items={summary.recentWaste} columns={[['Item', 'productName'], ['Weight', item => formatNumber(item.recycledWeight) + ' kg'], ['Date', item => formatDate(item.updatedAt)]]} empty="Your recycled items will appear here." /></Panel>
        </div>
        <Panel title="Sustainability badges"><DataState resource={badges}>{impact => <Badges badges={impact.badges} />}</DataState></Panel>
      </>}
      {role === 'admin' && <Panel title="Pickup activity"><div className="meter-list">{[['Pending', summary.pending, 'yellow'], ['Active', summary.active, 'blue'], ['Completed', summary.completed, 'green']].map(([label, value, color]) =>
        <div className="meter-row" key={label}><span>{label}</span><div className={'meter-track ' + color}><span style={{ width: (100 * value / Math.max(summary.pending + summary.active + summary.completed, 1)) + '%' }} /></div><strong>{value}</strong></div>
      )}</div></Panel>}
    </>}</DataState>
  </>;
}
