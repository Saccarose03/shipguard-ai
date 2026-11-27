import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const panelBox = xcss({
  padding: 'space.150',
  backgroundColor: 'elevation.surface.raised',
  borderRadius: 'border.radius.200',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
});

const checkRow = xcss({
  paddingBlock: 'space.075',
  borderBottomColor: 'color.border',
  borderBottomStyle: 'solid',
  borderBottomWidth: 'border.width',
});

function riskTone(level) {
  if (level === 'READY') return 'success';
  if (level === 'MEDIUM') return 'moved';
  return 'removed';
}

const IssueShieldPanel = () => {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fixing, setFixing] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const loadAudit = async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await invoke('getIssueAudit');
      setAudit(data);
    } catch (e) {
      setErr(e?.message || 'Unable to audit this issue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const handleAutoFix = async () => {
    if (!audit) return;
    setFixing(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await invoke('enrichIssue', { issueKey: audit.key });
      setAudit(res.audit);
      setMsg(res.message);
    } catch (e) {
      setErr(e?.message || 'Failed to enrich issue.');
    } finally {
      setFixing(false);
    }
  };

  if (loading && !audit) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text>Running ShipGuard context audit...</Text>
      </Inline>
    );
  }

  return (
    <Box xcss={panelBox}>
      <Stack space="space.150">
        {audit && (
          <>
            <Inline spread="space-between" alignBlock="center">
              <Inline space="space.100" alignBlock="center">
                <Heading as="h4">Ship Readiness: {audit.score}%</Heading>
                <Lozenge appearance={riskTone(audit.riskLevel)} isBold>
                  {audit.riskLevel}
                </Lozenge>
              </Inline>
              <Button appearance="subtle" onClick={loadAudit} isDisabled={loading}>
                Re-scan
              </Button>
            </Inline>

            <ProgressBar
              appearance={audit.score >= 80 ? 'success' : 'default'}
              value={audit.score / 100}
            />

            {msg && (
              <SectionMessage appearance="success">
                <Text>{msg}</Text>
              </SectionMessage>
            )}
            {err && (
              <SectionMessage appearance="error">
                <Text>{err}</Text>
              </SectionMessage>
            )}

            <Stack space="space.050">
              {audit.checks.map((chk) => (
                <Box key={chk.id} xcss={checkRow}>
                  <Stack space="space.025">
                    <Inline spread="space-between" alignBlock="center">
                      <Text weight="semibold">{chk.label}</Text>
                      <Lozenge appearance={chk.passed ? 'success' : 'removed'}>
                        {chk.passed ? `+${chk.weight} pts` : 'Missing'}
                      </Lozenge>
                    </Inline>
                    <Text>{chk.tip}</Text>
                  </Stack>
                </Box>
              ))}
            </Stack>

            {(!audit.labels?.includes('shipguard-reviewed') || audit.assignee === 'Unassigned') && (
              <Button appearance="primary" onClick={handleAutoFix} isDisabled={fixing}>
                {fixing
                  ? 'Fixing Context...'
                  : audit.labels?.includes('shipguard-reviewed')
                    ? 'Assign Me as Owner'
                    : 'Auto-Fix Context & Assign Owner'}
              </Button>
            )}
          </>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssueShieldPanel />
  </React.StrictMode>
);
