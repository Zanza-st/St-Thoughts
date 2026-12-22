import React, { useState } from 'react'
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, TextInput,
  RefreshControl, Modal, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native'
import { formatDistanceToNow } from 'date-fns'
import { useWasteBook, isDormant, daysQuiet } from '../hooks/useWasteBook'
import { Question, QuestionStatus } from '../lib/supabase'
import { colors, fonts, DORMANT_AFTER_DAYS } from '../theme'

const FILTERS: { key: QuestionStatus | 'all'; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'shelved', label: 'Shelved' },
  { key: 'all', label: 'All' },
]

/** Newton headed his notebook with this. It is the house rule of the feature. */
const EPIGRAPH = 'Amicus Plato amicus Aristoteles magis amica veritas'
const EPIGRAPH_GLOSS = 'Plato is my friend, Aristotle is my friend, but my best friend is truth.'

function formatKept(seconds: number): string {
  if (seconds < 60) return '0m'
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  const hours = seconds / 3600
  return hours < 10 ? `${hours.toFixed(1)}h` : `${Math.round(hours)}h`
}

function QuestionCard({ question, onPress }: { question: Question; onPress: () => void }) {
  const dormant = isDormant(question)
  const quiet = daysQuiet(question)

  return (
    <TouchableOpacity style={qs.card} onPress={onPress} activeOpacity={0.85}>
      <View style={qs.eyebrow}>
        <View style={qs.statusRow}>
          <View
            style={[
              qs.dot,
              question.status === 'resolved' && { backgroundColor: colors.green },
              question.status === 'shelved' && { backgroundColor: colors.textFaint },
              dormant && { backgroundColor: colors.amber },
            ]}
          />
          <Text style={[qs.statusText, dormant && { color: colors.amber }]}>
            {question.status === 'resolved'
              ? 'resolved'
              : question.status === 'shelved'
                ? 'shelved'
                : dormant ? `quiet ${quiet}d` : 'open'}
          </Text>
        </View>
        <Text style={qs.time}>
          {question.last_entry_at
            ? formatDistanceToNow(new Date(question.last_entry_at), { addSuffix: true })
            : 'never opened'}
        </Text>
      </View>

      <Text style={qs.title}>{question.title}</Text>
      {question.note ? (
        <Text style={qs.note} numberOfLines={2}>{question.note}</Text>
      ) : null}

      {question.resolution ? (
        <View style={qs.resolutionBox}>
          <Text style={qs.resolutionLabel}>WHERE IT LANDED</Text>
          <Text style={qs.resolutionText} numberOfLines={3}>{question.resolution}</Text>
        </View>
      ) : null}

      <View style={qs.metaRow}>
        <Text style={qs.meta}>{question.entry_count} entries</Text>
        <Text style={qs.metaSep}>·</Text>
        <Text style={qs.meta}>{formatKept(question.session_seconds)} kept</Text>
        {question.idea_id ? (
          <>
            <Text style={qs.metaSep}>·</Text>
            <Text style={[qs.meta, { color: colors.violet }]}>in the feed</Text>
          </>
        ) : null}
      </View>
    </TouchableOpacity>
  )
}

const qs = StyleSheet.create({
  card: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: 16, padding: 14, marginBottom: 10,
  },
  eyebrow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold },
  statusText: { fontFamily: fonts.mono, fontSize: 10, color: colors.textFaint, letterSpacing: 1 },
  time: { fontFamily: fonts.sans, fontSize: 11, color: colors.textFaint },
  title: { fontFamily: fonts.serif, fontSize: 18, color: colors.text, lineHeight: 26, marginBottom: 6 },
  note: { fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted, lineHeight: 20, marginBottom: 10 },
  resolutionBox: {
    backgroundColor: colors.greenWash, borderLeftWidth: 2, borderLeftColor: colors.green,
    borderRadius: 6, padding: 10, marginBottom: 10,
  },
  resolutionLabel: { fontFamily: fonts.mono, fontSize: 8, color: colors.green, letterSpacing: 1.5, marginBottom: 4 },
  resolutionText: { fontFamily: fonts.sans, fontSize: 12, color: colors.textMuted, lineHeight: 19 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { fontFamily: fonts.sans, fontSize: 11, color: colors.textFaint },
  metaSep: { color: colors.border },
})

export default function WasteBookScreen({ navigation }: any) {
  const [filter, setFilter] = useState<QuestionStatus | 'all'>('open')
  const [composeVisible, setComposeVisible] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newNote, setNewNote] = useState('')

  const { questions, dormant, stats, loading, error, refresh, createQuestion } = useWasteBook(filter)

  const submit = async () => {
    const created = await createQuestion(newTitle, newNote)
    setNewTitle('')
    setNewNote('')
    setComposeVisible(false)
    if (created) navigation.navigate('QuestionDetail', { questionId: created.id })
  }

  return (
    <View style={ws.root}>
      <View style={ws.topbar}>
        <View>
          <Text style={ws.wordmark}>THE WASTE BOOK</Text>
          <Text style={ws.wordmarkSub}>quaestiones</Text>
        </View>
        <TouchableOpacity onPress={() => setComposeVisible(true)} style={ws.newBtn}>
          <Text style={ws.newBtnText}>+ Question</Text>
        </TouchableOpacity>
      </View>

      <View style={ws.statRow}>
        <View style={ws.stat}>
          <Text style={ws.statVal}>{stats.open}</Text>
          <Text style={ws.statLabel}>OPEN</Text>
        </View>
        <View style={ws.stat}>
          <Text style={ws.statVal}>{stats.entries}</Text>
          <Text style={ws.statLabel}>ENTRIES</Text>
        </View>
        <View style={ws.stat}>
          <Text style={ws.statVal}>{stats.hours < 10 ? stats.hours.toFixed(1) : Math.round(stats.hours)}</Text>
          <Text style={ws.statLabel}>HOURS KEPT</Text>
        </View>
      </View>

      {dormant.length > 0 && filter === 'open' ? (
        <View style={ws.dawnings}>
          <Text style={ws.dawningsLabel}>
            DAWNINGS · {dormant.length} QUESTION{dormant.length === 1 ? '' : 'S'} GONE QUIET
          </Text>
          <Text style={ws.dawningsHint}>
            Newton's results came from returning, not from finishing. Nothing added in {DORMANT_AFTER_DAYS} days:
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ws.dawningsStrip}>
            {dormant.map((q) => (
              <TouchableOpacity
                key={q.id}
                style={ws.dawningCard}
                onPress={() => navigation.navigate('QuestionDetail', { questionId: q.id })}
                activeOpacity={0.85}
              >
                <Text style={ws.dawningDays}>{daysQuiet(q)}d</Text>
                <Text style={ws.dawningTitle} numberOfLines={3}>{q.title}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={ws.filterStrip}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[ws.fpill, filter === f.key && ws.fpillOn]}
            onPress={() => setFilter(f.key)}
          >
            <Text style={[ws.fpillText, filter === f.key && ws.fpillTextOn]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? <Text style={ws.error}>{error}</Text> : null}

      <FlatList
        data={questions}
        keyExtractor={(q) => q.id}
        contentContainerStyle={ws.list}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.gold} />
        }
        renderItem={({ item }) => (
          <QuestionCard
            question={item}
            onPress={() => navigation.navigate('QuestionDetail', { questionId: item.id })}
          />
        )}
        ListEmptyComponent={
          loading ? null : (
            <View style={ws.empty}>
              <Text style={ws.emptyEpigraph}>{EPIGRAPH}</Text>
              <Text style={ws.emptyGloss}>{EPIGRAPH_GLOSS}</Text>
              <Text style={ws.emptyBody}>
                {filter === 'open'
                  ? 'In 1664 Newton took a blank notebook and wrote forty-five questions across its pages, then spent years filling them in. Head your first page.'
                  : `Nothing ${filter === 'all' ? 'here' : filter} yet.`}
              </Text>
              {filter === 'open' ? (
                <TouchableOpacity style={ws.emptyBtn} onPress={() => setComposeVisible(true)}>
                  <Text style={ws.emptyBtnText}>Head a page</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )
        }
      />

      <Modal visible={composeVisible} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={ws.modal}
        >
          <View style={ws.modalHeader}>
            <Text style={ws.modalTitle}>Head a page</Text>
            <TouchableOpacity onPress={() => setComposeVisible(false)}>
              <Text style={{ color: colors.textMuted, fontSize: 16 }}>Cancel</Text>
            </TouchableOpacity>
          </View>

          <Text style={ws.fieldLabel}>THE QUESTION</Text>
          <TextInput
            style={ws.titleInput}
            placeholder="Of light & colours. Why does…"
            placeholderTextColor={colors.textFaint}
            value={newTitle}
            onChangeText={setNewTitle}
            multiline
            autoFocus
          />

          <Text style={ws.fieldLabel}>WHY KEEP IT OPEN</Text>
          <TextInput
            style={ws.noteInput}
            placeholder="What made you ask. What would count as an answer."
            placeholderTextColor={colors.textFaint}
            value={newNote}
            onChangeText={setNewNote}
            multiline
          />

          <Text style={ws.modalHint}>
            A question is not a task. It stays open until the truth turns up — months or years.
          </Text>

          <TouchableOpacity
            style={[ws.postBtn, !newTitle.trim() && ws.postBtnOff]}
            onPress={submit}
            disabled={!newTitle.trim()}
          >
            <Text style={ws.postBtnText}>Open the question</Text>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const ws = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    padding: 16, paddingTop: 52, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  wordmark: { fontFamily: fonts.display, fontSize: 28, color: colors.gold, letterSpacing: 2 },
  wordmarkSub: { fontFamily: fonts.sans, fontSize: 10, color: colors.textFaint, letterSpacing: 3, marginTop: 2 },
  newBtn: { backgroundColor: colors.goldDeep, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  newBtnText: { color: '#fff', fontFamily: fonts.sansMedium, fontSize: 13 },

  statRow: { flexDirection: 'row', padding: 14, gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  stat: { flex: 1, backgroundColor: colors.raised, borderRadius: 8, padding: 10, alignItems: 'center' },
  statVal: { fontFamily: fonts.display, fontSize: 24, color: colors.gold, letterSpacing: 1 },
  statLabel: { fontFamily: fonts.sans, fontSize: 9, color: colors.textFaint, letterSpacing: 1, marginTop: 2 },

  dawnings: {
    paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.amberWash,
  },
  dawningsLabel: { fontFamily: fonts.mono, fontSize: 9, color: colors.amber, letterSpacing: 1.5 },
  dawningsHint: { fontFamily: fonts.sans, fontSize: 11, color: colors.textMuted, lineHeight: 17, marginTop: 5 },
  dawningsStrip: { gap: 8, paddingVertical: 10 },
  dawningCard: {
    width: 150, backgroundColor: colors.surface, borderWidth: 1,
    borderColor: 'rgba(245,166,35,.3)', borderRadius: 12, padding: 11, marginRight: 8,
  },
  dawningDays: { fontFamily: fonts.display, fontSize: 18, color: colors.amber, letterSpacing: 1 },
  dawningTitle: { fontFamily: fonts.serifRegular, fontSize: 13, color: colors.text, lineHeight: 19, marginTop: 3 },

  filterStrip: { flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  fpill: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20,
    borderWidth: 1, borderColor: colors.borderLoud,
  },
  fpillOn: { borderColor: colors.goldDeep, backgroundColor: colors.goldWash },
  fpillText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textFaint },
  fpillTextOn: { color: colors.gold },

  error: { fontFamily: fonts.sans, fontSize: 12, color: colors.amber, paddingHorizontal: 16, paddingBottom: 6 },
  list: { padding: 14, paddingTop: 4 },

  empty: { padding: 24, alignItems: 'center' },
  emptyEpigraph: {
    fontFamily: fonts.serifItalic, fontSize: 15, color: colors.gold,
    textAlign: 'center', lineHeight: 24,
  },
  emptyGloss: {
    fontFamily: fonts.sans, fontSize: 11, color: colors.textFaint,
    textAlign: 'center', lineHeight: 18, marginTop: 8, marginBottom: 18,
  },
  emptyBody: {
    fontFamily: fonts.sans, fontSize: 13, color: colors.textMuted,
    textAlign: 'center', lineHeight: 21,
  },
  emptyBtn: {
    marginTop: 18, borderWidth: 1, borderColor: colors.goldDeep,
    borderRadius: 10, paddingHorizontal: 20, paddingVertical: 11,
  },
  emptyBtnText: { fontFamily: fonts.sans, fontSize: 14, color: colors.gold },

  modal: { flex: 1, backgroundColor: colors.bg, padding: 20, paddingTop: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text },
  fieldLabel: { fontFamily: fonts.mono, fontSize: 9, color: colors.textFaint, letterSpacing: 1.5, marginBottom: 7 },
  titleInput: {
    backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    padding: 14, color: colors.text, fontSize: 17, fontFamily: fonts.serifRegular,
    minHeight: 80, textAlignVertical: 'top', marginBottom: 18, lineHeight: 25,
  },
  noteInput: {
    backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border, borderRadius: 12,
    padding: 14, color: colors.text, fontSize: 14, fontFamily: fonts.sans,
    minHeight: 90, textAlignVertical: 'top', marginBottom: 14,
  },
  modalHint: {
    fontFamily: fonts.sans, fontSize: 11, color: colors.textFaint,
    lineHeight: 18, marginBottom: 18,
  },
  postBtn: { backgroundColor: colors.goldDeep, borderRadius: 12, padding: 15, alignItems: 'center' },
  postBtnOff: { opacity: 0.4 },
  postBtnText: { color: '#fff', fontFamily: fonts.sansMedium, fontSize: 15 },
})
