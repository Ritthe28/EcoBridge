import { Check, Circle, Clock3, Gift, Leaf, Package, Recycle, Truck } from 'lucide-react';
import { formatDate, formatTime } from './UI';

const stages = [
  ['Waste registered', [], Package], ['Pickup requested', ['Pending'], Clock3],
  ['Pickup approved', ['Approved'], Check], ['Collector assigned', ['Assigned', 'Scheduled', 'Out for Pickup'], Truck],
  ['Waste collected', ['Collected'], Package], ['Delivered to recycler', ['Delivered to Recycler'], Truck],
  ['Recycling started', ['Recycling in Progress'], Recycle], ['Recycling completed', ['Recycled'], Leaf],
  ['Reward credited', ['Completed'], Gift]
];

export function TrackingTimeline({ pickup }) {
  const history = pickup.statusHistory || [];
  const final = pickup.status === 'Completed';
  const noReward = final && (pickup.totalReward === 0 || pickup.rewardCredited === false);
  const cancelled = ['Cancelled', 'Rejected'].includes(pickup.status);
  const current = stages.findIndex(([, statuses]) => statuses.includes(pickup.status));

  return <ol className="timeline">
    {stages.map(([label, statuses, Icon], index) => {
      const entry = history.find(item => statuses.includes(item.status));
      const state = (noReward && index === 8) ? 'pending' : (!cancelled && !final && index === current) ? 'current' : (entry || index === 0) ? 'done' : 'pending';
      const date = entry?.date || (index === 0 ? pickup.wasteIds?.map(waste => waste.createdAt).filter(Boolean).sort()[0] : null);
      return <li className={'timeline-step ' + state} key={label}><span>{state === 'done' ? <Check size={16} /> : state === 'current' ? <Icon size={16} /> : <Circle size={13} />}</span>
        <div><strong>{noReward && index === 8 ? 'No points earned' : label}</strong>{date && <small>{formatDate(date)}</small>}</div></li>;
    })}
    {cancelled && <li className="timeline-step stopped"><span><Circle size={13} /></span><div><strong>{pickup.status}</strong><small>{formatDate(history.at(-1)?.date)}</small></div></li>}
  </ol>;
}

export function StatusHistory({ entries }) {
  return <ol className="history-list">{[...entries].reverse().map((entry, index) => <li key={entry._id || index}><strong>{entry.status}</strong><small>{formatTime(entry.date)}{entry.updatedUser?.name ? ' · ' + entry.updatedUser.name : ''}</small>{entry.remarks && <p>{entry.remarks}</p>}</li>)}</ol>;
}
