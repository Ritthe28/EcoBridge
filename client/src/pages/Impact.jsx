import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CircleCheck, Leaf, Package, Recycle, Truck, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DataState, Empty, Header, Input, Panel, Stats, useData } from '../components/UI';
import { Badges } from './Overview';

const colors = ['#18763d', '#61a779', '#b1ce82', '#d2a343', '#56788c', '#43725a'];

function BarPanel({ title, records }) {
  return <Panel title={title}>{records.length ? <div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={records} margin={{ left: -12, right: 9 }}><CartesianGrid vertical={false} strokeDasharray="4 4" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} unit=" kg" /><Tooltip formatter={value => [value + ' kg', 'Weight']} /><Bar dataKey="weight" radius={[5, 5, 0, 0]} fill={colors[0]} /></BarChart></ResponsiveContainer></div> : <Empty>No verified weight in this period.</Empty>}</Panel>;
}

export default function Impact() {
  const { user } = useApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const role = user.role;
  const endpoint = { admin: '/admin/reports', recycler: '/recycler/reports', customer: '/customer/impact' }[role];
  const query = new URLSearchParams();
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  const resource = useData(endpoint + '?' + query);
  return <>
    <Header title={role === 'admin' ? 'Reports and Analytics' : role === 'recycler' ? 'Recycling Reports' : 'Environmental Impact'} description="Review waste weights and trends from verified recycling records.">
      <Input label="From" type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} />
      <Input label="To" type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} />
    </Header>
    <DataState resource={resource}>{data => <>
      <Stats items={[
        ['Verified weight recycled', data.weight, Recycle, ' kg'],
        ['Completed recycling pickups', data.completed, CircleCheck], ['Items recycled', data.items, Package],
        ...(role === 'customer' ? [] : [['Waste collected (all time)', data.collected, Truck, ' kg'], ['Waste rejected in recycling', data.rejected, Leaf, ' kg'], ['Customers with pickups', data.participants, Users]])
      ]} />
      <div className="dashboard-grid">
        <Panel title="Monthly recycling activity">{data.months.length ? <div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={data.months} margin={{ left: -12, right: 9 }}><CartesianGrid vertical={false} strokeDasharray="4 4" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} unit=" kg" /><Tooltip formatter={value => [value + ' kg', 'Recycled']} /><Line dataKey="weight" type="linear" stroke={colors[0]} strokeWidth={3} dot /></LineChart></ResponsiveContainer></div> : <Empty>No recorded recycling in this period.</Empty>}</Panel>
        <Panel title="Recycled weight by category">{data.categories.some(item => item.weight > 0) ? <><div className="chart pie-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data.categories.filter(item => item.weight > 0)} nameKey="name" dataKey="weight" innerRadius={47} outerRadius={83} paddingAngle={3}>{data.categories.filter(item => item.weight > 0).map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]} />)}</Pie><Tooltip formatter={value => value + ' kg'} /></PieChart></ResponsiveContainer></div><div className="chart-legend">{data.categories.filter(item => item.weight > 0).map((item, index) => <span key={item.name}><i style={{ background: colors[index % colors.length] }} /> {item.name} · {item.weight} kg</span>)}</div></> : <Empty>No verified recycled weight yet.</Empty>}</Panel>
        {role === 'admin' && <><BarPanel title="Centre performance" records={data.centres} /><BarPanel title="Collected weight by category (all time)" records={data.collectedCategories} /></>}
      </div>
      {role === 'customer' && !from && !to && <Panel title="Sustainability badges"><Badges badges={data.badges} /></Panel>}
    </>}</DataState>
  </>;
}
