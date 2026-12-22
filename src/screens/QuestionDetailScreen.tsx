import React, { useState, useEffect, useRef } from 'react'
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, TextInput,
  KeyboardAvoidingView, Platform, Alert, Modal, ActivityIndicator,
} from 'react-native'
import { formatDistanceToNow, format } from 'date-fns'
import { useQuestion, daysQuiet, daysOpen } from '../hooks/useWasteBook'
import { EntrySource, QuestionEntry } from '../lib/supabase'
import { colors, fonts } from '../theme'

const SOURCES: { key: EntrySource; label: string; hint: string }[] = [
  { key: 'thought',      label: 'thought',    hint: 'Came to you unprompted.' },
  { key: 'reading',      label: 'reading',    hint: 'Found in a book or paper.' },
  { key: 'experiment',   label: 'experiment', hint: 'You tried it and watched.' },
  { key: 'conversation', label: 'talk',       hint: 'Someone said something.' },
  { key: 'rederivation', label: 'pass',       hint: 'Read to the sticking point, then started again.' },
]

const SOURCE_COLOR: Record<EntrySource, string> = {
  thought: colors.gold,
  reading: colors.blue,
  experiment: colors.green,
  conversation: colors.violet,
  rederivation: colors.amber,
}

const CATEGORIES = ['startup', 'creative', 'tech', 'commerce', 'film', 'design']

function clock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = Math.floor(totalSeconds % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatKept(seconds: number): string {
  if (seconds < 60) return '0m'
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  const hours = seconds / 3600
  return hours < 10 ? `${hours.toFixed(1)}h` : `${Math.round(hours)}h`
}

function EntryRow({ entry }: { entry: QuestionEntry }) {
  const accent = SOURCE_COLOR[entry.source]
  const label = entry.source === 'rederivation'
    ? `pass ${entry.pass_number ?? '?'}`
    : SOURCES.find((s) => s.key === entry.source)?.label ?? entry.source

  return (
    <View style={es.row}>
      <View style={es.gutter}>
        <View style={[es.dot, { backgroundColor: accent }]} />
        <View style={es.rail} />
      </View>
      <View style={es.content}>
        <View style={es.head}>
          <Text style={[es.source, { color: accent }]}>{label}</Text>
          <Text style={es.time}>
            {formatDistanceToNow(new Date(entry.created_at), { addSuffix: true })}
          </Text>
        </View>
        <Text style={es.body}>{entry.body}</Text>
        <Text style={es.stamp}>{format(new Date(entry.created_at), 'd MMM yyyy · HH:mm')}</Text>
      </View>
    </View>
  )
}

const es = StyleSheet.create({
  row: { flexDirection: 'row', gap: 11 },
  gutter: { alignItems: 'center', width: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  rail: { flex: 1, width: 1, backgroundColor: colors.border, marginVertical: 4 },
  content: { flex: 1, paddingBottom: 20 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  source: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1 },
  time: { fontFamily: fonts.sans, fontSize: 10, color: colors.textFaint },
  body: { fontFamily: fonts.sans, fontSize: 14, color: colors.textMuted, lineHeight: 22 },
  stamp: { fontFamily: fonts.mono, fontSize: 9, color: colors.textFaint, marginTop: 6, letterSpacing: 0.5 },
})

export default function QuestionDetailScreen({ route, navigation }: any) {
  const { questionId }: { questionId: string } = route.params
  const {
    question, entries, sessions, nextPass, loading, error,
    addEntry, logSession, resolve, reopen, promoteToIdea,
  } = useQuestion(questionId)

  const [entryText, setEntryText] = useState('')
  const [source, setSource] = useState<EntrySource>('thought')
  const [resolveVisible, setResolveVisible] = useState(false)
  const [resolutionText, setResolutionText] = useState('')
  const [promoteVisible, setPromoteVisible] = useState(false)
  const [category, setCategory] = useState('startup')
  const [promoting, setPromoting] = useState(false)

  // "I keep the subject constantly before me" — a running session on this question.
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const startedAt = useRef<number | null>(null)

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => {
      if (startedAt.current) setElapsed((Date.now() - startedAt.current) / 1000)
    }, 1000)
    return () => clearInterval(id)
  }, [running])

  const startSession = () => {
    startedAt.current = Date.now()
    setElapsed(0)
    setRunning(true)
  }

  const stopSession = async () => {
    setRunning(false)
    const seconds = startedAt.current ? (Date.now() - startedAt.current) / 1000 : 0
    startedAt.current = null
    setElapsed(0)
    if (seconds < 30) {
      Alert.alert('Too short to count', 'Sit with it for at least half a minute.')
      return
    }
    await logSession(seconds)
  }

  const submitEntry = async () => {
    if (!entryText.trim()) return
    await addEntry(entryText, source)
    setEntryText('')
  }

  const submitResolution = async () => {
    await resolve(resolutionText)
    setResolutionText('')
    setResolveVisible(false)
  }

  const submitPromotion = async () => {
    setPromoting(true)
    const idea = await promoteToIdea(category)
    setPromoting(false)
    setPromoteVisible(false)
    if (idea) {
      Alert.alert(
        'Posted to the feed',
        'The question is now an idea others can vote on. It stays in your waste book either way.',
      )
    }
  }

  if (loading && !question) {
    return (
      <View style={dsx.loading}>
        <ActivityIndicator color={colors.gold} />
      </View>
    )
  }

  if (!question) {
    return (
      <View style={dsx.loading}>
        <Text style={dsx.errorText}>{error ?? 'That question could not be opened.'}</Text>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={dsx.backText}>← waste book</Text>
        </TouchableOpacity>
      </View>
    )
  }

  const passes = entries.filter((e) => e.source === 'rederivation').length
  const openFor = daysOpen(question)

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView style={dsx.root} contentContainerStyle={dsx.container} keyboardShouldPersistTaps="handled">

        <View style={dsx.topbar}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={dsx.backText}>← waste book</Text>
          </TouchableOpacity>
          <Text style={dsx.statusChip}>{question.status}</Text>
        </View>

        <View style={dsx.hero}>
          <Text style={dsx.title}>{question.title}</Text>
          {question.note ? <Text style={dsx.note}>{question.note}</Text> : null}
          <Text style={dsx.opened}>
            Opened {format(new Date(question.created_at), 'd MMMM yyyy')} · {openFor} days ago
          </Text>
        </View>

        <View style={dsx.statRow}>
          <View style={dsx.stat}>
            <Text style={dsx.statVal}>{question.entry_count}</Text>
            <Text style={dsx.statLabel}>ENTRIES</Text>
          </View>
          <View style={dsx.stat}>
            <Text style={dsx.statVal}>{formatKept(question.session_seconds)}</Text>
            <Text style={dsx.statLabel}>KEPT BEFORE ME</Text>
          </View>
          <View style={dsx.stat}>
            <Text style={dsx.statVal}>{passes}</Text>
            <Text style={dsx.statLabel}>PASSES</Text>
          </View>
          <View style={dsx.stat}>
            <Text style={dsx.statVal}>{daysQuiet(question)}</Text>
            <Text style={dsx.statLabel}>DAYS QUIET</Text>
          </View>
        </View>

        {question.resolution ? (
          <View style={dsx.resolutionBlock}>
            <Text style={dsx.sectionLabel}>WHERE IT LANDED</Text>
            <Text style={dsx.resolutionText}>{question.resolution}</Text>
            {question.resolved_at ? (
              <Text style={dsx.opened}>
                Resolved {format(new Date(question.resolved_at), 'd MMMM yyyy')}
              </Text>
            ) : null}
            <TouchableOpacity style={dsx.reopenBtn} onPress={reopen}>
              <Text style={dsx.reopenText}>Reopen — truth moved on</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Session timer */}
        <View style={dsx.sessionBlock}>
          <Text style={dsx.sectionLabel}>KEEP THE SUBJECT BEFORE YOU</Text>
          <View style={dsx.sessionRow}>
            <Text style={[dsx.clock, running && { color: colors.gold }]}>{clock(elapsed)}</Text>
            <TouchableOpacity
              style={[dsx.sessionBtn, running && dsx.sessionBtnOn]}
              onPress={running ? stopSession : startSession}
            >
              <Text style={[dsx.sessionBtnText, running && { color: colors.bg }]}>
                {running ? 'Stop & log' : 'Sit with it'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={dsx.sessionHint}>
            {running
              ? 'Wait till the first dawnings open slowly, by little and little, into a full and clear light.'
              : `${sessions.length} session${sessions.length === 1 ? '' : 's'} logged against this question.`}
          </Text>
        </View>

        {/* Entry composer */}
        <View style={dsx.composeBlock}>
          <Text style={dsx.sectionLabel}>ADD TO THE BOOK</Text>
          <View style={dsx.sourceRow}>
            {SOURCES.map((s) => (
              <TouchableOpacity
                key={s.key}
                style={[
                  dsx.sourceChip,
                  source === s.key && { borderColor: SOURCE_COLOR[s.key], backgroundColor: colors.raised },
                ]}
                onPress={() => setSource(s.key)}
              >
                <Text style={[dsx.sourceChipText, source === s.key && { color: SOURCE_COLOR[s.key] }]}>
                  {s.key === 'rederivation' ? `pass ${nextPass}` : s.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={dsx.sourceHint}>{SOURCES.find((s) => s.key === source)?.hint}</Text>
          <TextInput
            style={dsx.entryInput}
            placeholder="Rough is fine. This is scratch paper, not a fair copy."
            placeholderTextColor={colors.textFaint}
            value={entryText}
            onChangeText={setEntryText}
            multiline
          />
          <TouchableOpacity
            style={[dsx.entryBtn, !entryText.trim() && dsx.entryBtnOff]}
            onPress={submitEntry}
            disabled={!entryText.trim()}
          >
            <Text style={dsx.entryBtnText}>Enter it</Text>
          </TouchableOpacity>
        </View>

        {/* Timeline */}
        <View style={dsx.entriesBlock}>
          <Text style={dsx.sectionLabel}>
            {entries.length} ENTR{entries.length === 1 ? 'Y' : 'IES'}
          </Text>
          {entries.length === 0 ? (
            <Text style={dsx.emptyEntries}>
              Nothing under this heading yet. Newton left some of his forty-five headings blank
              for years before anything went under them.
            </Text>
          ) : (
            entries.map((e) => <EntryRow key={e.id} entry={e} />)
          )}
        </View>

        {/* Outcomes */}
        <View style={dsx.outcomeBlock}>
          {question.status !== 'resolved' ? (
            <TouchableOpacity style={dsx.resolveBtn} onPress={() => setResolveVisible(true)}>
              <Text style={dsx.resolveBtnText}>Resolve this question</Text>
            </TouchableOpacity>
          ) : null}

          {question.idea_id ? (
            <View style={dsx.promotedNote}>
              <Text style={dsx.promotedText}>Already posted to the feed as an idea.</Text>
            </View>
          ) : (
            <TouchableOpacity style={dsx.promoteBtn} onPress={() => setPromoteVisible(true)}>
              <Text style={dsx.promoteBtnText}>Post to the feed as an idea</Text>
            </TouchableOpacity>
          )}
        </View>

        {error ? <Text style={dsx.errorText}>{error}</Text> : null}
      </ScrollView>

      {/* Resolve */}
      <Modal visible={resolveVisible} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={dsx.modal}
        >
          <View style={dsx.modalHeader}>
            <Text style={dsx.modalTitle}>Where it landed</Text>
            <TouchableOpacity onPress={() => setResolveVisible(false)}>
              <Text style={{ color: colors.textMuted, fontSize: 16 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
          <Text style={dsx.modalQuestion}>{question.title}</Text>
          <TextInput
            style={dsx.resolutionInput}
            placeholder="What the answer turned out to be — and what convinced you."
            placeholderTextColor={colors.textFaint}
            value={resolutionText}
            onChangeText={setResolutionText}
            multiline
            autoFocus
          />
          <Text style={dsx.modalHint}>
            You can reopen it later. Newton did, repeatedly.
          </Text>
          <TouchableOpacity style={dsx.postBtn} onPress={submitResolution}>
            <Text style={dsx.postBtnText}>Resolve</Text>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* Promote */}
      <Modal visible={promoteVisible} animationType="slide" presentationStyle="pageSheet">
        <View style={dsx.modal}>
          <View style={dsx.modalHeader}>
            <Text style={dsx.modalTitle}>Post to the feed</Text>
            <TouchableOpacity onPress={() => setPromoteVisible(false)}>
              <Text style={{ color: colors.textMuted, fontSize: 16 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
          <Text style={dsx.modalQuestion}>{question.title}</Text>
          <Text style={dsx.modalHint}>
            Posts the question, your note, and its five most recent entries as a public idea.
            A question worked for {openFor} days carries more than a cold pitch.
          </Text>
          <Text style={dsx.sectionLabel}>CATEGORY</Text>
          <View style={dsx.sourceRow}>
            {CATEGORIES.map((c) => (
              <TouchableOpacity
                key={c}
                style={[dsx.sourceChip, category === c && dsx.catChipOn]}
                onPress={() => setCategory(c)}
              >
                <Text style={[dsx.sourceChipText, category === c && { color: colors.gold }]}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            style={[dsx.postBtn, promoting && dsx.entryBtnOff]}
            onPress={submitPromotion}
            disabled={promoting}
          >
            <Text style={dsx.postBtnText}>{promoting ? 'Posting…' : 'Post idea'}</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  )
}

const dsx = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  container: { paddingBottom: 60 },
  loading: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 14 },

  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 16, paddingTop: 52,
  },
  backText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textFaint },
  statusChip: { fontFamily: fonts.mono, fontSize: 10, color: colors.gold, letterSpacing: 1.5 },

  hero: { padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontFamily: fonts.serif, fontSize: 24, color: colors.text, lineHeight: 34, marginBottom: 12 },
  note: { fontFamily: fonts.sans, fontSize: 14, color: colors.textMuted, lineHeight: 22, marginBottom: 12 },
  opened: { fontFamily: fonts.mono, fontSize: 10, color: colors.textFaint, letterSpacing: 0.5 },

  statRow: { flexDirection: 'row', padding: 14, gap: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  stat: { flex: 1, backgroundColor: colors.raised, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center' },
  statVal: { fontFamily: fonts.display, fontSize: 22, color: colors.gold, letterSpacing: 1 },
  statLabel: { fontFamily: fonts.sans, fontSize: 8, color: colors.textFaint, letterSpacing: 0.8, marginTop: 2, textAlign: 'center' },

  sectionLabel: { fontFamily: fonts.mono, fontSize: 9, color: colors.textFaint, letterSpacing: 1.5, marginBottom: 10 },

  resolutionBlock: {
    padding: 16, backgroundColor: colors.greenWash,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  resolutionText: { fontFamily: fonts.sans, fontSize: 14, color: colors.text, lineHeight: 22, marginBottom: 10 },
  reopenBtn: {
    marginTop: 12, borderWidth: 1, borderColor: 'rgba(62,207,142,.4)',
    borderRadius: 10, padding: 11, alignItems: 'center',
  },
  reopenText: { fontFamily: fonts.sans, fontSize: 13, color: colors.green },

  sessionBlock: { padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  sessionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  clock: { fontFamily: fonts.monoMedium, fontSize: 32, color: colors.textFaint, letterSpacing: 1 },
  sessionBtn: {
    borderWidth: 1, borderColor: colors.goldDeep, borderRadius: 10,
    paddingHorizontal: 18, paddingVertical: 11,
  },
  sessionBtnOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  sessionBtnText: { fontFamily: fonts.sans, fontSize: 14, color: colors.gold },
  sessionHint: {
    fontFamily: fonts.serifItalic, fontSize: 12, color: colors.textFaint,
    lineHeight: 19, marginTop: 12,
  },

  composeBlock: { padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  sourceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  sourceChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
    borderWidth: 1, borderColor: colors.borderLoud,
  },
  catChipOn: { borderColor: colors.goldDeep, backgroundColor: colors.goldWash },
  sourceChipText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textFaint },
  sourceHint: { fontFamily: fonts.sans, fontSize: 11, color: colors.textFaint, marginBottom: 12, lineHeight: 17 },
  entryInput: {
    backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    padding: 14, color: colors.text, fontSize: 14, fontFamily: fonts.sans,
    minHeight: 100, textAlignVertical: 'top', marginBottom: 10,
  },
  entryBtn: { backgroundColor: colors.goldDeep, borderRadius: 10, padding: 13, alignItems: 'center' },
  entryBtnOff: { opacity: 0.4 },
  entryBtnText: { color: '#fff', fontFamily: fonts.sansMedium, fontSize: 14 },

  entriesBlock: { padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  emptyEntries: { fontFamily: fonts.sans, fontSize: 13, color: colors.textFaint, lineHeight: 21 },

  outcomeBlock: { padding: 16, gap: 10 },
  resolveBtn: {
    borderWidth: 1, borderColor: 'rgba(62,207,142,.4)', borderRadius: 10,
    padding: 13, alignItems: 'center',
  },
  resolveBtnText: { fontFamily: fonts.sans, fontSize: 14, color: colors.green },
  promoteBtn: {
    borderWidth: 1, borderColor: colors.borderLoud, borderRadius: 10,
    padding: 13, alignItems: 'center',
  },
  promoteBtnText: { fontFamily: fonts.sans, fontSize: 14, color: colors.textMuted },
  promotedNote: { padding: 13, alignItems: 'center' },
  promotedText: { fontFamily: fonts.sans, fontSize: 13, color: colors.violet },

  errorText: { fontFamily: fonts.sans, fontSize: 12, color: colors.amber, padding: 16 },

  modal: { flex: 1, backgroundColor: colors.bg, padding: 20, paddingTop: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  modalTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  modalQuestion: { fontFamily: fonts.serifRegular, fontSize: 16, color: colors.gold, lineHeight: 24, marginBottom: 16 },
  resolutionInput: {
    backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    padding: 14, color: colors.text, fontSize: 14, fontFamily: fonts.sans,
    minHeight: 120, textAlignVertical: 'top', marginBottom: 12,
  },
  modalHint: { fontFamily: fonts.sans, fontSize: 11, color: colors.textFaint, lineHeight: 18, marginBottom: 18 },
  postBtn: { backgroundColor: colors.goldDeep, borderRadius: 12, padding: 15, alignItems: 'center' },
  postBtnText: { color: '#fff', fontFamily: fonts.sansMedium, fontSize: 15 },
})
