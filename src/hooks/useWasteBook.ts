import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  supabase,
  Question,
  QuestionEntry,
  QuestionSession,
  QuestionStatus,
  EntrySource,
} from '../lib/supabase'
import { DORMANT_AFTER_DAYS } from '../theme'

/** A question is dormant when nothing has been added to it for a fortnight. */
export function isDormant(q: Question): boolean {
  if (q.status !== 'open') return false
  const since = q.last_entry_at ?? q.created_at
  const days = (Date.now() - new Date(since).getTime()) / 86_400_000
  return days >= DORMANT_AFTER_DAYS
}

export function daysQuiet(q: Question): number {
  const since = q.last_entry_at ?? q.created_at
  return Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000)
}

/** How long the question has been open, regardless of when it was last touched. */
export function daysOpen(q: Question): number {
  return Math.max(0, Math.floor((Date.now() - new Date(q.created_at).getTime()) / 86_400_000))
}

// ── List view ────────────────────────────────────────────────────────────────

export function useWasteBook(status: QuestionStatus | 'all' = 'open') {
  const [questions, setQuestions] = useState<Question[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchQuestions = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setQuestions([]); return }

      let query = supabase
        .from('questions')
        .select('*')
        .eq('user_id', user.id)

      if (status !== 'all') query = query.eq('status', status)

      // Least-recently-touched first: the ones most in need of returning to.
      const { data, error: fetchError } = await query
        .order('last_entry_at', { ascending: true, nullsFirst: true })
        .limit(200)

      if (fetchError) throw fetchError
      setQuestions(data ?? [])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [status])

  useEffect(() => {
    fetchQuestions()

    const channel = supabase
      .channel('waste-book-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'questions' }, fetchQuestions)
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [fetchQuestions])

  const createQuestion = async (title: string, note?: string) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || !title.trim()) return null
    const { data, error: insertError } = await supabase
      .from('questions')
      .insert({
        user_id: user.id,
        title: title.trim(),
        note: note?.trim() || null,
      })
      .select()
      .single()
    if (insertError) { setError(insertError.message); return null }
    if (data) setQuestions((prev) => [data as Question, ...prev])
    return data as Question | null
  }

  const setStatus = async (questionId: string, next: QuestionStatus, resolution?: string) => {
    const patch: Record<string, unknown> = { status: next }
    if (next === 'resolved') patch.resolution = resolution?.trim() || null
    const { error: updateError } = await supabase
      .from('questions')
      .update(patch)
      .eq('id', questionId)
    if (updateError) { setError(updateError.message); return }
    setQuestions((prev) =>
      status === 'all'
        ? prev.map((q) => (q.id === questionId ? { ...q, ...patch } as Question : q))
        : prev.filter((q) => q.id !== questionId),
    )
  }

  const deleteQuestion = async (questionId: string) => {
    const { error: deleteError } = await supabase.from('questions').delete().eq('id', questionId)
    if (deleteError) { setError(deleteError.message); return }
    setQuestions((prev) => prev.filter((q) => q.id !== questionId))
  }

  const dormant = useMemo(() => questions.filter(isDormant), [questions])

  const stats = useMemo(() => ({
    open: questions.filter((q) => q.status === 'open').length,
    entries: questions.reduce((sum, q) => sum + q.entry_count, 0),
    hours: questions.reduce((sum, q) => sum + q.session_seconds, 0) / 3600,
  }), [questions])

  return {
    questions,
    dormant,
    stats,
    loading,
    error,
    refresh: fetchQuestions,
    createQuestion,
    setStatus,
    deleteQuestion,
  }
}

// ── Detail view ──────────────────────────────────────────────────────────────

export function useQuestion(questionId: string) {
  const [question, setQuestion] = useState<Question | null>(null)
  const [entries, setEntries] = useState<QuestionEntry[]>([])
  const [sessions, setSessions] = useState<QuestionSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [questionRes, entriesRes, sessionsRes] = await Promise.all([
        supabase.from('questions').select('*').eq('id', questionId).single(),
        supabase
          .from('question_entries')
          .select('*')
          .eq('question_id', questionId)
          .order('created_at', { ascending: false }),
        supabase
          .from('question_sessions')
          .select('*')
          .eq('question_id', questionId)
          .order('created_at', { ascending: false }),
      ])
      if (questionRes.error) throw questionRes.error
      setQuestion(questionRes.data as Question)
      setEntries((entriesRes.data ?? []) as QuestionEntry[])
      setSessions((sessionsRes.data ?? []) as QuestionSession[])
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [questionId])

  useEffect(() => { fetchAll() }, [fetchAll])

  /** Next pass number for the re-derivation habit: read, get stuck, start over. */
  const nextPass = useMemo(() => {
    const passes = entries
      .filter((e) => e.source === 'rederivation')
      .map((e) => e.pass_number ?? 0)
    return (passes.length ? Math.max(...passes) : 0) + 1
  }, [entries])

  const addEntry = async (body: string, source: EntrySource) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || !body.trim()) return
    const { data, error: insertError } = await supabase
      .from('question_entries')
      .insert({
        question_id: questionId,
        user_id: user.id,
        body: body.trim(),
        source,
        pass_number: source === 'rederivation' ? nextPass : null,
      })
      .select()
      .single()
    if (insertError) { setError(insertError.message); return }
    if (data) {
      setEntries((prev) => [data as QuestionEntry, ...prev])
      setQuestion((prev) => prev && {
        ...prev,
        entry_count: prev.entry_count + 1,
        last_entry_at: (data as QuestionEntry).created_at,
      })
    }
  }

  const logSession = async (durationSeconds: number, note?: string) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || durationSeconds <= 0) return
    const { data, error: insertError } = await supabase
      .from('question_sessions')
      .insert({
        question_id: questionId,
        user_id: user.id,
        duration_seconds: Math.round(durationSeconds),
        note: note?.trim() || null,
      })
      .select()
      .single()
    if (insertError) { setError(insertError.message); return }
    if (data) {
      setSessions((prev) => [data as QuestionSession, ...prev])
      setQuestion((prev) => prev && {
        ...prev,
        session_seconds: prev.session_seconds + Math.round(durationSeconds),
        last_entry_at: (data as QuestionSession).created_at,
      })
    }
  }

  const resolve = async (resolution: string) => {
    const { data, error: updateError } = await supabase
      .from('questions')
      .update({ status: 'resolved', resolution: resolution.trim() || null })
      .eq('id', questionId)
      .select()
      .single()
    if (updateError) { setError(updateError.message); return }
    if (data) setQuestion(data as Question)
  }

  const reopen = async () => {
    const { data, error: updateError } = await supabase
      .from('questions')
      .update({ status: 'open', resolution: null })
      .eq('id', questionId)
      .select()
      .single()
    if (updateError) { setError(updateError.message); return }
    if (data) setQuestion(data as Question)
  }

  /**
   * Publish a question to the public feed as an Idea. What gets posted is the
   * question plus whatever it has accumulated — the point is that a question
   * worked for months is worth more than a cold pitch.
   */
  const promoteToIdea = async (category: string) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || !question) return null

    const recent = entries.slice(0, 5).map((e) => `· ${e.body}`).join('\n')
    const body = [
      question.note,
      question.resolution ? `Where it landed: ${question.resolution}` : null,
      recent ? `From the waste book:\n${recent}` : null,
      `Kept open ${daysOpen(question)} days · ${question.entry_count} entries`,
    ].filter(Boolean).join('\n\n')

    const { data: idea, error: ideaError } = await supabase
      .from('ideas')
      .insert({
        author_id: user.id,
        title: question.title.substring(0, 120),
        body: body || question.title,
        category,
      })
      .select()
      .single()

    if (ideaError) { setError(ideaError.message); return null }

    const { data: updated } = await supabase
      .from('questions')
      .update({ idea_id: idea.id })
      .eq('id', questionId)
      .select()
      .single()

    if (updated) setQuestion(updated as Question)
    return idea
  }

  return {
    question,
    entries,
    sessions,
    nextPass,
    loading,
    error,
    refresh: fetchAll,
    addEntry,
    logSession,
    resolve,
    reopen,
    promoteToIdea,
  }
}
