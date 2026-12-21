import { useState } from 'react'
import { MessageSquare, Send } from 'lucide-react'
import { addComment, listComments } from '../../api/commentsApi'
import { getErrorMessage } from '../../api/errors'
import { useFetch } from '../../hooks/useFetch'
import { useToast } from '../../hooks/useToast'
import { LIMITS } from '../../utils/constants'
import { formatDate, relativeTime } from '../../utils/format'
import Avatar from '../ui/Avatar'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import ErrorState from '../ui/ErrorState'
import { SectionLoader } from '../ui/Spinner'
import { Textarea } from '../ui/Field'

export default function CommentSection({ incidentId, onAdded }) {
  const toast = useToast()
  const { data, loading, error, reload } = useFetch(() => listComments(incidentId, { limit: 100 }), incidentId)
  const [content, setContent] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const text = content.trim()
    if (!text) return setFieldError('Write a comment before posting.')
    if (text.length > LIMITS.commentMax) return setFieldError(`Comments are limited to ${LIMITS.commentMax} characters.`)
    setFieldError('')
    setSubmitting(true)
    try {
      await addComment(incidentId, text)
      setContent('')
      toast.success('Comment added.')
      reload()
      onAdded?.()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const comments = data?.comments

  return (
    <div>
      {loading && !comments ? (
        <SectionLoader height="h-32" />
      ) : error && !comments ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !comments?.length ? (
        <EmptyState icon={MessageSquare} title="No comments yet" description="Start the conversation below." />
      ) : (
        <ul className="space-y-4">
          {comments.map((c) => (
            <li key={c._id} className="flex gap-3">
              <Avatar name={c.author?.name} />
              <div className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-sm">
                  <span className="font-medium text-slate-900">{c.author?.name || 'Unknown'}</span>{' '}
                  <span className="text-xs text-slate-400" title={formatDate(c.createdAt)}>{relativeTime(c.createdAt)}</span>
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{c.content}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
        <Textarea label="Add a comment" rows={3} value={content} onChange={(e) => { setContent(e.target.value); setFieldError('') }} error={fieldError} hint={`${content.length}/${LIMITS.commentMax}`} placeholder="Share an update or ask a question" />
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={submitting}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" /> Post comment
          </Button>
        </div>
      </form>
    </div>
  )
}
