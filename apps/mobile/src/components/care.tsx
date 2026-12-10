import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Button, Input, Loading, P, Pills, Row, colors } from '@/components/ui';
import { api, fmtDay } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';

export const dhakaDate = (offset: number) => new Date(Date.now() + 6 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
export const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' });

export function nextSlotLabel(iso?: string | null) {
  if (!iso) return null;
  const day = new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  const prefix = day === dhakaDate(0) ? 'Today' : day === dhakaDate(1) ? 'Tomorrow' : dayLabel(day);
  return `${prefix} ${timeLabel(iso)}`;
}

/** "New" until a doctor has verified reviews. */
export function RatingText({ rating, count }: { rating: number; count: number }) {
  if (!count) return <Text style={{ color: colors.muted, fontSize: 12 }}>New</Text>;
  return (
    <Row gap={3}>
      <Ionicons name="star" size={12} color={colors.warning} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.charcoal }}>{rating.toFixed(1)}</Text>
      <Text style={{ fontSize: 12, color: colors.muted }}>({count})</Text>
    </Row>
  );
}

export function Stars({ value, onChange, size = 18 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <Row gap={4}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} disabled={!onChange} onPress={() => onChange?.(n)} accessibilityRole={onChange ? 'button' : undefined} accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} hitSlop={6}>
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={size} color={n <= value ? colors.warning : colors.border} />
        </Pressable>
      ))}
    </Row>
  );
}

export function FavouriteToggle({ doctorId, initial }: { doctorId: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  return (
    <Pressable
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={on ? 'Remove from my doctors' : 'Save to my doctors'}
      onPress={async () => {
        if (on) await api.del(`/doctors/${doctorId}/favourite`);
        else await api.put(`/doctors/${doctorId}/favourite`, {});
        setOn(!on);
      }}
    >
      <Ionicons name={on ? 'heart' : 'heart-outline'} size={22} color={on ? colors.error : colors.muted} />
    </Pressable>
  );
}

export function SlotPicker({ doctorId, mode, value, onChange, initialDate }: { doctorId: string; mode: string; value: string | null; onChange: (t: string | null) => void; initialDate?: string }) {
  const [date, setDate] = useState(initialDate && initialDate >= dhakaDate(0) && initialDate <= dhakaDate(9) ? initialDate : dhakaDate(0));
  const slots = useApi<{ time: string }[]>(`/doctors/${doctorId}/slots?date=${date}&mode=${mode}`, [date, mode]);
  const days = Array.from({ length: 10 }, (_, i) => dhakaDate(i));
  return (
    <View style={{ gap: 10 }}>
      <Pills value={date} onChange={(v) => { setDate(v); onChange(null); }} options={days.map((x, i) => ({ value: x, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabel(x) }))} />
      {slots.loading ? <Loading /> : slots.data?.length === 0 ? <P muted>No free slots on this day. Try another date.</P> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {slots.data?.map((s) => {
            const on = value === s.time;
            return (
              <Pressable key={s.time} onPress={() => onChange(s.time)} style={{ paddingVertical: 8, width: '30%', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: on ? colors.teal : colors.border, backgroundColor: on ? colors.teal : '#fff' }} accessibilityState={{ selected: on }}>
                <Text style={{ color: on ? '#fff' : colors.charcoal }}>{timeLabel(s.time)}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function ReviewList({ items }: { items: any[] }) {
  if (!items.length) return <P small muted>No reviews yet. Only patients who completed a visit can leave one.</P>;
  return (
    <View style={{ gap: 12 }}>
      {items.map((r) => (
        <View key={r.id} style={{ gap: 4, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 10 }}>
          <Row>
            <Stars value={r.rating} size={14} />
            <Text style={{ fontWeight: '600', fontSize: 13 }}>{r.reviewer}</Text>
            <Text style={{ color: colors.success, fontSize: 11 }}>Verified visit</Text>
          </Row>
          {r.text ? <P small>{r.text}</P> : null}
          {r.reply ? <View style={{ backgroundColor: colors.bgSoft, borderRadius: 10, padding: 8 }}><Text style={{ color: colors.teal, fontSize: 11, fontWeight: '600' }}>Doctor’s reply</Text><P small>{r.reply}</P></View> : null}
          <P small muted>{fmtDay(r.createdAt)}</P>
        </View>
      ))}
    </View>
  );
}

/** Pre-visit form; ticked reports are shared with this doctor only until 30 days after the visit. */
export function IntakeForm({ appt, onSaved }: { appt: any; onSaved: () => void }) {
  const recs = useApi<any[]>('/patients/me/records');
  const i = appt.intake;
  const [symptoms, setSymptoms] = useState<string>(i?.symptoms ?? appt.reason ?? '');
  const [duration, setDuration] = useState<string>(i?.duration ?? '');
  const [currentMeds, setMeds] = useState<string>(i?.currentMeds ?? '');
  const [questions, setQuestions] = useState<string>(i?.questions ?? '');
  const [ids, setIds] = useState<string[]>(i?.recordIds ?? []);
  const a = useAction();
  return (
    <View style={{ gap: 10 }}>
      <Input label="What is the main problem?" value={symptoms} onChangeText={setSymptoms} multiline />
      <Input label="Since when?" value={duration} onChangeText={setDuration} placeholder="e.g. 2 weeks" />
      <Input label="Medicines you take now" value={currentMeds} onChangeText={setMeds} />
      <Input label="Questions for the doctor" value={questions} onChangeText={setQuestions} multiline />
      <P bold>Share reports with this doctor</P>
      <P small muted>Only reports you switch on are shared, with this doctor only, until 30 days after the visit.</P>
      {recs.loading ? <Loading /> : recs.data?.length === 0 ? <P small muted>No reports in your records yet.</P> : recs.data?.map((r) => (
        <Row key={r.id}>
          <View style={{ flex: 1 }}><P small>{r.title}</P><P small muted>{fmtDay(r.recordDate ?? r.createdAt)}</P></View>
          <Switch value={ids.includes(r.id)} onValueChange={(v) => setIds(v ? [...ids, r.id] : ids.filter((x) => x !== r.id))} accessibilityLabel={`Share ${r.title}`} />
        </Row>
      ))}
      <Alert>{a.error}</Alert>
      <Alert tone="success">{a.ok}</Alert>
      <Button
        title={i ? 'Update pre-visit form' : 'Send to doctor'}
        disabled={symptoms.trim().length < 3}
        busy={a.busy}
        onPress={() => a.run(async () => {
          await api.put(`/appointments/${appt.id}/intake`, { symptoms, duration: duration || undefined, currentMeds: currentMeds || undefined, questions: questions || undefined, recordIds: ids });
          onSaved();
        }, 'Saved. Your doctor will see this before the visit.')}
      />
    </View>
  );
}

export function IntakeSummary({ appt }: { appt: any }) {
  const i = appt.intake;
  if (!i) return <P small muted>The patient has not filled in the pre-visit form.</P>;
  return (
    <View style={{ gap: 6 }}>
      <P small muted>Main problem</P><P>{i.symptoms}</P>
      {i.duration ? <><P small muted>Since</P><P>{i.duration}</P></> : null}
      {i.currentMeds ? <><P small muted>Current medicines</P><P>{i.currentMeds}</P></> : null}
      {i.questions ? <><P small muted>Questions</P><P>{i.questions}</P></> : null}
      <P small muted>Reports shared for this visit</P>
      {appt.sharedRecords?.length ? appt.sharedRecords.map((r: any) => <P key={r.id}>• {r.title}</P>) : <P>None</P>}
    </View>
  );
}
