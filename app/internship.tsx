// "Road to the internship" (mockup 18): coding problems solved, projects, and
// applications through each stage. Tap + Easy / Medium / Hard after each problem.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet, useFeedback, useEdited } from '../src/components/feedback';
import { DayStepper, Field, NumberStepper, Segmented } from '../src/components/inputs';
import { BackHeader, Panel, Screen } from '../src/components/screen';
import { Body, Button, Display } from '../src/components/ui';
import { MONTH_SHORT, WEEKDAY_SHORT, dayKey, parseDay } from '../src/lib/time';
import type { AppStage, Application, Difficulty, Project } from '../src/lib/types';
import { STAGES, dsaSummary, pipeline } from '../src/logic/internship';
import { useApp } from '../src/state/AppData';
import { useExtras } from '../src/state/Extras';
import { colors, onPastel } from '../src/theme';

const STAGE: Record<AppStage, { label: string; bg: string; dot: string; verb: string }> = {
  wishlist: { label: 'Wishlist', bg: colors.soft, dot: colors.border, verb: 'Saved' },
  applied: { label: 'Applied', bg: colors.blue, dot: '#CFE3FA', verb: 'Applied' },
  interview: { label: 'Interview', bg: colors.butter, dot: '#FFE08A', verb: 'Interview' },
  offer: { label: 'Offer', bg: colors.mint, dot: '#8FDDB8', verb: 'Offer' },
  rejected: { label: 'Not this time', bg: colors.blush, dot: '#F2A0B8', verb: 'Closed' },
};
const when = (d: string) => `${WEEKDAY_SHORT[parseDay(d).getDay()]} ${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]}`;
const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];

export default function Internship() {
  const { profile } = useApp();
  const { dsa, projects, applications, addProblem, undoProblem, saveProject, deleteProject, saveApplication, deleteApplication, setDsaTarget, missing } = useExtras();
  const { toast, confirm, celebrate } = useFeedback();
  const [project, setProject] = useState<{ p: Project | null } | null>(null);
  const [app, setApp] = useState<{ a: Application | null } | null>(null);
  const [targetOpen, setTargetOpen] = useState(false);
  const [filter, setFilter] = useState<AppStage | null>(null);
  const target = profile?.dsaWeeklyTarget ?? 15;
  const sum = dsaSummary(dsa, dayKey());
  const pipe = pipeline(applications);
  const shown = filter ? applications.filter((a) => a.stage === filter) : applications;

  async function solved(d: Difficulty) {
    await addProblem(d);
    celebrate(sum.thisWeek + 1 === target ? 'cheer' : 'done');
    toast(`+1 ${d} · ${sum.thisWeek + 1} of ${target} this week`);
  }

  return (
    <Screen>
      <BackHeader kicker="INTERNSHIP PREP" title="Road to the internship" />
      {missing ? <Body size={13} weight="heavy" color={onPastel.peach}>Run supabase/migrations/3_more.sql in Supabase to save this.</Body> : null}

      <Panel bg={colors.blue} title="Coding problems" right={`this week ${sum.thisWeek} / ${target}`} onRightPress={() => setTargetOpen(true)}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <Display size={40} style={{ lineHeight: 42 }}>{sum.total}</Display>
          <Body size={13} weight="heavy" style={{ flex: 1, paddingBottom: 6 }}>solved · {sum.easy} easy · {sum.medium} medium · {sum.hard} hard</Body>
        </View>
        <View style={s.track}><View style={[s.fill, { width: `${Math.min(100, (sum.thisWeek / target) * 100)}%` }]} /></View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {DIFFS.map((d) => (
            <Pressable key={d} onPress={() => solved(d)} accessibilityRole="button" accessibilityLabel={`Solved one ${d} problem`} style={s.solve}>
              <Body size={13} weight="heavy">+ {d[0].toUpperCase() + d.slice(1)}</Body>
            </Pressable>
          ))}
        </View>
        {dsa.length ? (
          <Pressable onPress={async () => { await undoProblem(); toast('Last problem removed'); }} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Body size={12} weight="heavy" color={colors.primary}>Undo last</Body>
          </Pressable>
        ) : null}
      </Panel>

      <Panel bg={colors.lilac} title="Projects" right="+ Add" onRightPress={() => setProject({ p: null })}>
        {projects.length === 0 ? <Body size={13} weight="bold" color={onPastel.lilac}>Add what you’re building, and move the bar as it grows.</Body> : null}
        {projects.map((p) => (
          <Pressable key={p.id} onPress={() => setProject({ p })} accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.progress}%. Edit.`} style={{ gap: 4, minHeight: 44, justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Body size={13} weight="heavy">{p.name}</Body>
              <Body size={13} weight="heavy">{p.progress}%</Body>
            </View>
            <View style={[s.track, { height: 8 }]}><View style={[s.fill, { height: 8, width: `${p.progress}%` }]} /></View>
          </Pressable>
        ))}
      </Panel>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Display size={21}>Applications</Display>
        <Body size={12} weight="heavy" color={colors.mute}>{applications.length} total</Body>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {STAGES.map((st) => {
          const on = filter === st;
          return (
            <Pressable key={st} onPress={() => setFilter(on ? null : st)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${pipe[st]} ${STAGE[st].label}. ${on ? 'Showing only these.' : 'Tap to show only these.'}`}
              style={[s.stage, { backgroundColor: STAGE[st].bg, borderColor: on ? colors.ink : 'transparent' }]}>
              <Display size={24} style={{ lineHeight: 26 }}>{pipe[st]}</Display>
              <Body size={12} weight="heavy">{STAGE[st].label}</Body>
            </Pressable>
          );
        })}
      </View>
      {shown.map((a) => (
        <Pressable key={a.id} onPress={() => setApp({ a })} accessibilityRole="button" style={s.appRow}>
          <View style={[s.dot, { backgroundColor: STAGE[a.stage].dot }]} />
          <View style={{ flex: 1 }}>
            <Body size={14} weight="heavy">{a.company} · {a.role}</Body>
            <Body size={12} weight="heavy" color={colors.mute}>{STAGE[a.stage].verb} {when(a.stageDate)}</Body>
          </View>
        </Pressable>
      ))}
      <Button title="+ Add an application" kind="accent" style={{ height: 56, borderRadius: 18 }} onPress={() => setApp({ a: null })} />

      <ProjectSheet open={!!project} project={project?.p ?? null} onClose={() => setProject(null)}
        onSave={async (p) => { await saveProject(p); setProject(null); toast(`${p.name} · ${p.progress}%`); }}
        onDelete={async (p) => {
          if (!(await confirm({ title: `Delete ${p.name}?`, message: 'This can’t be undone.', confirmLabel: 'Delete', destructive: true }))) return;
          await deleteProject(p.id); setProject(null); toast('Project deleted');
        }} />
      <AppSheet open={!!app} app={app?.a ?? null} onClose={() => setApp(null)}
        onSave={async (a) => { await saveApplication(a); setApp(null); if (a.stage === 'offer' || a.stage === 'interview') celebrate('cheer'); toast(a.stage === 'offer' ? `An offer from ${a.company}!` : `${a.company} saved`); }}
        onDelete={async (a) => {
          if (!(await confirm({ title: `Delete ${a.company}?`, message: 'This can’t be undone.', confirmLabel: 'Delete', destructive: true }))) return;
          await deleteApplication(a.id); setApp(null); toast('Application deleted');
        }} />
      <TargetSheet open={targetOpen} value={target} onClose={() => setTargetOpen(false)}
        onSave={async (n) => {
          try { await setDsaTarget(n); setTargetOpen(false); toast(`Weekly target: ${n} problems`); }
          catch { toast('Could not save. Run 3_more.sql first, or check your internet.'); }
        }} />
    </Screen>
  );
}

function ProjectInner({ project, onClose, onSave, onDelete }: {
  project: Project | null; onClose: () => void; onSave: (p: Omit<Project, 'id'> & { id?: string }) => Promise<void>; onDelete: (p: Project) => Promise<void>;
}) {
  const [name, setName] = useState(project?.name ?? '');
  const [progress, setProgress] = useState(project?.progress ?? 0);
  const dirty = useEdited([name, progress]);
  return (
    <Sheet visible dirty={dirty} onClose={onClose} kicker="PROJECT" title={project ? project.name : 'Add a project'}
      footer={<Button title="Save project" kind="accent" disabled={!name.trim()} onPress={() => onSave({ id: project?.id, name: name.trim(), progress })} />}>
      <Field label="Name" value={name} onChange={setName} placeholder="PERN project: auth + DB" maxLength={50} />
      <NumberStepper label="How far along" value={progress} onChange={setProgress} min={0} max={100} step={5} suffix="%" />
      {project ? <Button title="Delete project" kind="soft" onPress={() => onDelete(project)} /> : null}
    </Sheet>
  );
}
function ProjectSheet(props: { open: boolean } & Parameters<typeof ProjectInner>[0]) { return props.open ? <ProjectInner {...props} /> : null; }

function AppInner({ app, onClose, onSave, onDelete }: {
  app: Application | null; onClose: () => void; onSave: (a: Omit<Application, 'id'> & { id?: string }) => Promise<void>; onDelete: (a: Application) => Promise<void>;
}) {
  const [company, setCompany] = useState(app?.company ?? '');
  const [role, setRole] = useState(app?.role ?? '');
  const [stage, setStage] = useState<AppStage>(app?.stage ?? 'applied');
  const [date, setDate] = useState(app?.stageDate ?? dayKey());
  const valid = company.trim() && role.trim();
  const dirty = useEdited([company, role, stage, date]);
  return (
    <Sheet visible tall dirty={dirty} onClose={onClose} kicker="APPLICATION" title={app ? app.company : 'Add an application'}
      footer={<Button title="Save application" kind="accent" disabled={!valid} onPress={() => onSave({ id: app?.id, company: company.trim(), role: role.trim(), stage, stageDate: date })} />}>
      <Field label="Company" value={company} onChange={setCompany} placeholder="Fintech startup" maxLength={50} />
      <Field label="Role" value={role} onChange={setRole} placeholder="SDE intern" maxLength={50} />
      <Segmented label="Stage" value={stage} onPick={(v) => { setStage(v); if (v !== app?.stage) setDate(dayKey()); }}
        options={STAGES.map((st) => ({ id: st, label: STAGE[st].label }))} />
      <Pressable onPress={() => setStage('rejected')} accessibilityRole="radio" accessibilityState={{ selected: stage === 'rejected' }}
        style={[s.closed, stage === 'rejected' && { backgroundColor: colors.blush, borderColor: colors.ink }]}>
        <Body size={13} weight="heavy">Not this time</Body>
      </Pressable>
      <DayStepper label={stage === 'interview' ? 'Interview day' : 'Date'} value={date} onChange={setDate} />
      {app ? <Button title="Delete application" kind="soft" onPress={() => onDelete(app)} /> : null}
    </Sheet>
  );
}
function AppSheet(props: { open: boolean } & Parameters<typeof AppInner>[0]) { return props.open ? <AppInner {...props} /> : null; }

function TargetInner({ value, onClose, onSave }: { value: number; onClose: () => void; onSave: (n: number) => Promise<void> }) {
  const [n, setN] = useState(value);
  const dirty = useEdited(n);
  return (
    <Sheet visible dirty={dirty} onClose={onClose} kicker="CODING PROBLEMS" title="Weekly target" footer={<Button title="Save target" kind="accent" onPress={() => onSave(n)} />}>
      <NumberStepper label="Problems a week" value={n} onChange={setN} min={1} max={200} />
    </Sheet>
  );
}
function TargetSheet(props: { open: boolean } & Parameters<typeof TargetInner>[0]) { return props.open ? <TargetInner {...props} /> : null; }

const s = StyleSheet.create({
  track: { height: 12, borderRadius: 6, backgroundColor: '#fff', overflow: 'hidden' },
  fill: { height: 12, borderRadius: 6, backgroundColor: colors.ink },
  solve: { flex: 1, height: 44, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  stage: { flex: 1, borderRadius: 16, paddingVertical: 8, alignItems: 'center', borderWidth: 2 },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, minHeight: 56 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: colors.ink },
  closed: { minHeight: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
});
