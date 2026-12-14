'use client'

import { useMemo, useState } from 'react'
import { ArrowDownRight, Check, Clock, Crown, Flame, Pencil, Percent, Share2, Sparkles, TrendingDown, Wine } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { TieNames } from '@/components/widgets/TieNames'
import { useTournamentData } from '@/lib/supabase/useTournamentData'
import { useWhiskyBringers } from '@/lib/supabase/useWhiskyBringers'
import { computeCareerRecords } from '@/lib/supabase/stats'
import { mandatoryBringerForWeek } from '@/lib/supabase/standings'
import { generousWhiskyBringers, mostWhiskyBringers } from '@/lib/supabase/whiskyBringers'
import { formatWeekKey, getCurrentWeekKey } from '@/lib/utils/dateHelpers'
import { copyText } from '@/lib/utils/clipboard'
import { regularsOnly } from '@/lib/utils/playerHelpers'

/** Share-text holder (kept inline "A = B = C" so the copied text reads flat). */
function shareHolder(name: string, tie?: string[]): string {
  return tie && tie.length ? [name, ...tie].join(' = ') : name
}

type Tone = 'good' | 'bad'

const TONE_BOX: Record<Tone, string> = {
  good: 'border-success/30 bg-gradient-to-br from-success/10 to-transparent',
  bad: 'border-destructive/25 bg-gradient-to-br from-destructive/10 to-transparent',
}
const TONE_ICON: Record<Tone, string> = {
  good: 'bg-success/15 text-success',
  bad: 'bg-destructive/15 text-destructive',
}
const TONE_VALUE: Record<Tone, string> = {
  good: 'text-success',
  bad: 'text-destructive',
}

function StatPill({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-center backdrop-blur-sm">
      <p className="text-lg font-extrabold leading-none tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10px] text-muted-foreground">{label}</p>
    </div>
  )
}

/** Horizontal record row: icon, title + holder, big value on the end. */
function RecordRow({
  icon,
  tone,
  title,
  holder,
  value,
  unit,
  index,
}: {
  icon: React.ReactNode
  tone: Tone
  title: string
  holder: React.ReactNode
  value: React.ReactNode
  unit: string
  index: number
}) {
  return (
    <div
      className={`rise-in flex items-center gap-3 rounded-2xl border p-4 ${TONE_BOX[tone]}`}
      style={{ '--i': index } as React.CSSProperties}
    >
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${TONE_ICON[tone]}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-muted-foreground">{title}</p>
        <div className="text-base leading-tight">{holder}</div>
      </div>
      <span className="flex shrink-0 flex-col items-center">
        <span className={`text-3xl font-extrabold leading-none tabular-nums ${TONE_VALUE[tone]}`}>{value}</span>
        <span className="mt-0.5 text-[10px] text-muted-foreground">{unit}</span>
      </span>
    </div>
  )
}

/**
 * Career records + all-time champion trophy cabinet, powered entirely by
 * client-side data. A hero crown for the all-time #1, the winning records,
 * the "wall of shame" (active losing streak, worst win %, confirmed mandatory
 * whisky bringers), and שולחן נדיב for voluntary bringers.
 */
export function RecordsBoard() {
  const { players, matches, loading } = useTournamentData()
  const [copied, setCopied] = useState(false)
  const [bringersOpen, setBringersOpen] = useState(false)
  const { history: bringerHistory, setGenerous, setMandatory } = useWhiskyBringers()

  const records = useMemo(() => computeCareerRecords(matches, players), [matches, players])
  const bringerRecord = useMemo(
    () => mostWhiskyBringers(bringerHistory, players),
    [bringerHistory, players]
  )
  const generousRows = useMemo(
    () => generousWhiskyBringers(bringerHistory, players),
    [bringerHistory, players]
  )
  const matchWeeks = useMemo(
    () =>
      [...new Set(matches.filter((m) => !m.deleted_at).map((m) => m.week_start_date))].sort((a, b) =>
        b.localeCompare(a)
      ),
    [matches]
  )
  const latestMatchWeek = matchWeeks[0] ?? null
  const bringerWeeks = useMemo(() => {
    const keys = [...matchWeeks]
    if (keys.length) {
      const current = getCurrentWeekKey()
      if (!keys.includes(current)) keys.push(current)
    }
    return keys.sort((a, b) => b.localeCompare(a))
  }, [matchWeeks])
  const bringerOptions = useMemo(
    () => regularsOnly(players).slice().sort((a, b) => a.name.localeCompare(b.name)),
    [players]
  )
  const playerNameById = useMemo(
    () => new Map(players.map((p) => [p.id, p.name])),
    [players]
  )
  const mandatoryByWeek = useMemo(() => {
    const map = new Map<string, NonNullable<ReturnType<typeof mandatoryBringerForWeek>>>()
    for (const weekKey of bringerWeeks) {
      const candidate = mandatoryBringerForWeek(weekKey, players, matches)
      if (candidate) map.set(weekKey, candidate)
    }
    return map
  }, [bringerWeeks, players, matches])
  const pendingMandatory =
    latestMatchWeek &&
    mandatoryByWeek.get(latestMatchWeek) &&
    !bringerHistory[latestMatchWeek]?.mandatory
      ? mandatoryByWeek.get(latestMatchWeek)!
      : null

  if (loading) return <p className="py-10 text-center text-muted-foreground">טוען…</p>

  const champion = records.overallChampion

  const shareText = champion
    ? `👑 אלוף כל הזמנים בקובה: ${shareHolder(champion.name, champion.tie)} עם ${champion.points} נק׳ (פרשים ${champion.goalDifference > 0 ? '+' : ''}${champion.goalDifference})`
    : 'עדיין אין נתונים כדי להכתיר אלוף כל הזמנים 😅'

  const onCopy = async () => {
    const ok = await copyText(shareText)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const hasShame = Boolean(records.currentLossStreak || records.worstRatio || bringerRecord)

  return (
    <div className="flex flex-col gap-4">
      {/* Trophy cabinet */}
      <div className="rise-in relative overflow-hidden rounded-3xl border border-primary/40 bg-gradient-to-br from-primary/20 via-primary/5 to-accent/10 p-5">
        <div className="shine-sweep pointer-events-none absolute inset-y-0 start-1/4 w-1/4 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary/20 text-primary">
              {champion ? <Crown className="h-7 w-7" /> : <Clock className="h-7 w-7 text-muted-foreground" />}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-muted-foreground">אלוף כל הזמנים</p>
              {champion ? (
                <p className="text-2xl font-extrabold leading-tight">
                  <TieNames name={champion.name} tie={champion.tie} />
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">אין עדיין מספיק משחקים כדי להכתיר אלוף</p>
              )}
            </div>
          </div>
          {champion && (
            <Button size="sm" variant="outline" onClick={() => void onCopy()}>
              {copied ? (
                <>
                  <Check className="h-4 w-4" /> הועתק
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" /> שיתוף
                </>
              )}
            </Button>
          )}
        </div>

        {champion && (
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            <StatPill value={champion.points} label="נקודות" />
            <StatPill value={`${champion.goalDifference > 0 ? '+' : ''}${champion.goalDifference}`} label="פרשים" />
            <StatPill value={champion.matches} label="משחקים" />
          </div>
        )}
      </div>

      {pendingMandatory && latestMatchWeek && (
        <div className="rise-in flex flex-col gap-3 rounded-2xl border border-accent/40 bg-accent/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/20 text-accent">
              <Wine className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-medium text-muted-foreground">
                אישור מביא הוויסקי · {formatWeekKey(latestMatchWeek)}
              </p>
              <p className="text-sm font-bold">
                {pendingMandatory.playerName} היה צריך להביא את הוויסקי — הוא הביא?
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              size="sm"
              variant="success"
              onClick={() => void setMandatory(latestMatchWeek, pendingMandatory.playerId, true)}
            >
              כן, הביא 🥃
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void setMandatory(latestMatchWeek, pendingMandatory.playerId, false)}
            >
              לא
            </Button>
          </div>
        </div>
      )}

      {(records.bestRatio || records.currentWinStreak) && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-1.5 px-1 text-sm font-bold">
            <Flame className="h-4 w-4 text-success" /> השיאים
          </h2>
          {records.bestRatio && (
            <RecordRow
              index={0}
              tone="good"
              icon={<Percent className="h-5 w-5" />}
              title="היחס הטוב ביותר"
              holder={<TieNames name={records.bestRatio.name} tie={records.bestRatio.tie} />}
              value={`${Math.round(records.bestRatio.winPercentage)}%`}
              unit="ניצחון"
            />
          )}
          {records.currentWinStreak && (
            <RecordRow
              index={1}
              tone="good"
              icon={<Flame className="h-5 w-5" />}
              title="הרצף הפעיל הכי ארוך"
              holder={<TieNames name={records.currentWinStreak.name} tie={records.currentWinStreak.tie} />}
              value={records.currentWinStreak.length}
              unit="ברצף"
            />
          )}
        </section>
      )}

      {(hasShame || bringerWeeks.length > 0) && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="flex items-center gap-1.5 text-sm font-bold">
              <TrendingDown className="h-4 w-4 text-destructive" /> קיר הבושה
            </h2>
            {bringerWeeks.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs text-muted-foreground"
                onClick={() => setBringersOpen(true)}
              >
                <Pencil className="h-3.5 w-3.5" /> עריכת מביאי וויסקי
              </Button>
            )}
          </div>
          {records.currentLossStreak && (
            <RecordRow
              index={0}
              tone="bad"
              icon={<ArrowDownRight className="h-5 w-5" />}
              title="רצף ההפסדים הפעיל"
              holder={<TieNames name={records.currentLossStreak.name} tie={records.currentLossStreak.tie} />}
              value={records.currentLossStreak.length}
              unit="ברצף"
            />
          )}
          {records.worstRatio && (
            <RecordRow
              index={1}
              tone="bad"
              icon={<Percent className="h-5 w-5" />}
              title="אחוז הניצחונות הנמוך"
              holder={<TieNames name={records.worstRatio.name} tie={records.worstRatio.tie} />}
              value={`${Math.round(records.worstRatio.winPercentage)}%`}
              unit="ניצחון"
            />
          )}
          {bringerRecord && (
            <RecordRow
              index={2}
              tone="bad"
              icon={<Wine className="h-5 w-5" />}
              title="מביא הוויסקי הכי הרבה"
              holder={<TieNames name={bringerRecord.name} tie={bringerRecord.tie} />}
              value={bringerRecord.count}
              unit="פעמים"
            />
          )}
          {!records.currentLossStreak && !records.worstRatio && !bringerRecord && (
            <p className="rounded-xl border border-dashed border-border bg-surface/50 py-6 text-center text-sm text-muted-foreground">
              אין עדיין נתונים בקיר הבושה
            </p>
          )}
        </section>
      )}

      {generousRows.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-center gap-1.5 px-1 text-sm font-bold">
            <Sparkles className="h-4 w-4 text-accent" /> שולחן נדיב
          </h2>
          <div className="flex flex-col divide-y divide-border/60 overflow-hidden rounded-2xl border border-accent/30 bg-accent/5">
            {generousRows.map((row) => (
              <div key={row.playerId} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm font-semibold">{row.name}</span>
                <span className="flex items-center gap-1.5 text-sm font-bold tabular-nums text-accent">
                  <Wine className="h-4 w-4" /> {row.count} פעמים
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!champion && !records.currentWinStreak && !records.bestRatio && !hasShame && bringerWeeks.length === 0 && generousRows.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-surface/50 py-12 text-center">
          <p className="text-3xl">🏆</p>
          <p className="mt-2 text-sm text-muted-foreground">אין עדיין שיאים — רשמו את המשחק הראשון ופתחו את ארון הגביעים!</p>
        </div>
      )}

      <Modal
        open={bringersOpen}
        onClose={() => setBringersOpen(false)}
        title="מביאי הוויסקי"
      >
        <p className="mb-3 text-xs text-muted-foreground">
          חייב להביא: מי שהפסיד בשבוע שעבר (אחד בלבד). מביא כי בא לו: שולחן נדיב (אפשר לבחור כמה).
        </p>
        <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto pe-1">
          {bringerWeeks.map((weekKey) => {
            const weekRecord = bringerHistory[weekKey]
            const selectedIds = weekRecord?.generous ?? []
            const mandatoryCandidate = mandatoryByWeek.get(weekKey)
            const storedMandatory = weekRecord?.mandatory
            const mandatoryPlayerId = storedMandatory?.playerId ?? mandatoryCandidate?.playerId ?? null
            const mandatoryName = mandatoryPlayerId
              ? (playerNameById.get(mandatoryPlayerId) ?? '?')
              : null
            const mandatoryBrought = storedMandatory?.brought
            const toggleGenerous = (playerId: string) => {
              const next = selectedIds.includes(playerId)
                ? selectedIds.filter((id) => id !== playerId)
                : [...selectedIds, playerId]
              void setGenerous(weekKey, next)
            }
            return (
              <li key={weekKey} className="rounded-xl border border-border bg-background/40 p-2.5">
                <p className="mb-2 text-xs font-semibold text-muted-foreground">
                  {formatWeekKey(weekKey)}
                </p>

                <div className="mb-2.5">
                  <p className="mb-1 text-[11px] font-medium text-muted-foreground">
                    חייב להביא (הפסיד בשבוע שעבר)
                  </p>
                  {mandatoryName && mandatoryPlayerId ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold">{mandatoryName}</span>
                      <button
                        type="button"
                        aria-pressed={mandatoryBrought === true}
                        onClick={() => void setMandatory(weekKey, mandatoryPlayerId, true)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-200 ${
                          mandatoryBrought === true
                            ? 'border-success bg-success text-success-foreground'
                            : 'border-border bg-surface text-foreground hover:border-success/50'
                        }`}
                      >
                        הביא
                      </button>
                      <button
                        type="button"
                        aria-pressed={mandatoryBrought === false}
                        onClick={() => void setMandatory(weekKey, mandatoryPlayerId, false)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-200 ${
                          mandatoryBrought === false
                            ? 'border-destructive bg-destructive text-destructive-foreground'
                            : 'border-border bg-surface text-foreground hover:border-destructive/50'
                        }`}
                      >
                        לא הביא
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">אין נתוני ליגה משבוע שעבר</p>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-muted-foreground">
                    מביא כי בא לו (שולחן נדיב)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {bringerOptions.map((p) => {
                      const selected = selectedIds.includes(p.id)
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleGenerous(p.id)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-200 ${
                            selected
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-border bg-surface text-foreground hover:border-accent/50'
                          }`}
                        >
                          {p.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </Modal>
    </div>
  )
}
