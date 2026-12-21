import { Link, useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { Table, THead, TBody, Th, Td, Tr } from '../ui/Table'
import { PriorityBadge, StatusBadge } from '../ui/Badge'
import Avatar from '../ui/Avatar'
import { formatDate, relativeTime } from '../../utils/format'

export default function IncidentTable({ incidents, onDelete, compact = false }) {
  const navigate = useNavigate()
  return (
    <Table>
      <THead>
        <tr>
          <Th>ID</Th>
          <Th>Title</Th>
          <Th>Status</Th>
          <Th>Priority</Th>
          {!compact && <Th>Category</Th>}
          <Th>Assignee</Th>
          <Th>Created</Th>
          {onDelete && <Th><span className="sr-only">Actions</span></Th>}
        </tr>
      </THead>
      <TBody>
        {incidents.map((i) => (
          <Tr
            key={i._id}
            onClick={() => navigate(`/incidents/${i._id}`)}
          >
            <Td className="whitespace-nowrap font-mono text-xs text-slate-500">{i.incidentId}</Td>
            <Td className={compact ? 'min-w-[9rem] max-w-[13rem]' : 'min-w-[10rem] max-w-xs'}>
              <Link to={`/incidents/${i._id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-medium text-slate-900 hover:text-indigo-600">
                {i.title}
              </Link>
            </Td>
            <Td><StatusBadge status={i.status} /></Td>
            <Td><PriorityBadge priority={i.priority} /></Td>
            {!compact && <Td className="whitespace-nowrap">{i.category}</Td>}
            <Td>
              {i.assignedTo ? (
                <span className="flex max-w-[11rem] items-center gap-2 whitespace-nowrap" title={i.assignedTo.name}>
                  <Avatar name={i.assignedTo.name} size="sm" /> <span className="truncate">{i.assignedTo.name}</span>
                </span>
              ) : (
                <span className="text-slate-400">Unassigned</span>
              )}
            </Td>
            <Td className="whitespace-nowrap text-xs text-slate-500" title={formatDate(i.createdAt)}>{relativeTime(i.createdAt)}</Td>
            {onDelete && (
              <Td className="text-right">
                <button
                  type="button"
                  aria-label={`Delete ${i.incidentId}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onDelete(i)
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </Td>
            )}
          </Tr>
        ))}
      </TBody>
    </Table>
  )
}
