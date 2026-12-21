export function Table({ children, className = '' }) {
  return (
    <div className="relative overflow-x-auto">
      <table className={`min-w-full divide-y divide-slate-200 text-sm ${className}`}>{children}</table>
    </div>
  )
}
export const THead = ({ children }) => <thead className="bg-slate-50">{children}</thead>
export const TBody = ({ children }) => <tbody className="divide-y divide-slate-100 bg-white">{children}</tbody>
export const Th = ({ children, className = '' }) => (
  <th scope="col" className={`whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 ${className}`}>
    {children}
  </th>
)
export const Td = ({ children, className = '' }) => <td className={`px-4 py-3 align-middle text-slate-700 ${className}`}>{children}</td>
export function Tr({ onClick, onKeyDown, children, ...rest }) {
  const clickable = Boolean(onClick)
  return (
    <tr
      onClick={onClick}
      onKeyDown={clickable ? onKeyDown : undefined}
      className={clickable ? 'cursor-pointer hover:bg-slate-50' : ''}
      {...rest}
    >
      {children}
    </tr>
  )
}
