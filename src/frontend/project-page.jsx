import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  padding: 'space.250',
  borderRadius: 'border.radius.200',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
});

const heroStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.300',
  borderRadius: 'border.radius.300',
  borderColor: 'color.border.bold',
  borderStyle: 'solid',
  borderWidth: 'border.width',
});

const kpiStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  minWidth: '210px',
});

function formatSpaceLabel(sp) {
  if (!sp) return '';
  return String(sp.key || '').startsWith('~')
    ? `${sp.name} (Personal Space)`
    : `${sp.name} (${sp.key})`;
}

function riskAppearance(level) {
  if (level === 'READY') return 'success';
  if (level === 'MEDIUM') return 'moved';
  return 'removed';
}

function barAppearance(score) {
  if (score >= 80) return 'success';
  return 'default';
}

const ProjectRadarApp = () => {
  const [report, setReport] = useState(null);
  const [spaces, setSpaces] = useState([]);
  const [selectedSpace, setSelectedSpace] = useState(null);
  const [releaseName, setReleaseName] = useState('Sprint Release Readiness');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [busyIssue, setBusyIssue] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [publishedPage, setPublishedPage] = useState(null);
  const [bannerMsg, setBannerMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [auditData, spaceList] = await Promise.all([
        invoke('getProjectAudit'),
        invoke('listConfluenceSpaces'),
      ]);
      setReport(auditData);
      setSpaces(spaceList || []);
      if (spaceList && spaceList.length && !selectedSpace) {
        setSelectedSpace({ label: formatSpaceLabel(spaceList[0]), value: spaceList[0].key });
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to load Jira project readiness audit.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleEnrich = async (issueKey) => {
    setBusyIssue(issueKey);
    setBannerMsg(null);
    setErrorMsg(null);
    try {
      const res = await invoke('enrichIssue', { issueKey });
      setBannerMsg(res.message);
      await loadAll();
    } catch (err) {
      setErrorMsg(err?.message || `Failed to enrich ${issueKey}`);
    } finally {
      setBusyIssue(null);
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    setBannerMsg(null);
    setErrorMsg(null);
    try {
      const res = await invoke('seedDemoIssues');
      setBannerMsg(res.message);
      await loadAll();
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to seed demo sprint issues.');
    } finally {
      setSeeding(false);
    }
  };

  const handlePublish = async () => {
    if (!report) return;
    setPublishing(true);
    setErrorMsg(null);
    setPublishedPage(null);
    try {
      const res = await invoke('publishReport', {
        projectKey: report.projectKey,
        spaceKey: selectedSpace?.value,
        releaseName,
      });
      setPublishedPage(res);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to publish Release Report to Confluence.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !report) {
    return (
      <Box xcss={cardStyle}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>ShipGuard AI is scanning Jira issues & context readiness...</Text>
        </Inline>
      </Box>
    );
  }

  const makeTable = (items) => {
    const head = {
      cells: [
        { key: 'key', content: 'Issue' },
        { key: 'summary', content: 'Summary' },
        { key: 'status', content: 'Status' },
        { key: 'score', content: 'Readiness' },
        { key: 'gaps', content: 'Missing Context' },
        { key: 'action', content: 'Auto-Fix' },
      ],
    };

    const rows = items.map((it) => ({
      key: it.key,
      cells: [
        { key: 'key', content: <Text weight="bold">{it.key}</Text> },
        { key: 'summary', content: <Text>{it.summary.slice(0, 62)}</Text> },
        { key: 'status', content: <Lozenge>{it.status}</Lozenge> },
        {
          key: 'score',
          content: (
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance={riskAppearance(it.riskLevel)} isBold>
                {it.score}%
              </Lozenge>
              <Text>{it.riskLevel}</Text>
            </Inline>
          ),
        },
        {
          key: 'gaps',
          content: (
            <Text>
              {it.missing.length ? it.missing.slice(0, 2).join(' • ') : 'All 6 checks passed'}
            </Text>
          ),
        },
        {
          key: 'action',
          content: (() => {
            const hasReviewed = Array.isArray(it.labels) && it.labels.includes('shipguard-reviewed');
            const missingOwner = it.assignee === 'Unassigned';
            const canAutoFix = !hasReviewed || missingOwner;
            if (canAutoFix && it.score < 95) {
              return (
                <Button
                  appearance="primary"
                  isDisabled={busyIssue === it.key}
                  onClick={() => handleEnrich(it.key)}
                >
                  {busyIssue === it.key
                    ? 'Fixing...'
                    : hasReviewed && missingOwner
                      ? 'Assign Me'
                      : 'Auto-Fix Context'}
                </Button>
              );
            }
            if (it.isOpenHighBug) {
              return <Lozenge appearance="moved">Resolve Bug</Lozenge>;
            }
            return <Lozenge appearance="success">Verified</Lozenge>;
          })(),
        },
      ],
    }));

    return (
      <DynamicTable
        head={head}
        rows={rows}
        emptyView={<Text>No issues match this filter.</Text>}
      />
    );
  };

  const allIssues = report?.issues || [];
  const needsAttention = allIssues.filter((i) => i.riskLevel !== 'READY');
  const readyIssues = allIssues.filter((i) => i.riskLevel === 'READY');

  return (
    <Stack space="space.300">
      {/* HERO EXECUTIVE BANNER */}
      <Box xcss={heroStyle}>
        <Stack space="space.200">
          <Inline spread="space-between" alignBlock="center">
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center">
                <Heading as="h1">ShipGuard AI — Release Radar</Heading>
                <Lozenge appearance="inprogress" isBold>
                  ROVO + MCP READY
                </Lozenge>
              </Inline>
              <Text>
                Build with context. Ship with confidence. Live engineering readiness audit for project{' '}
                {report?.projectKey}.
              </Text>
            </Stack>
            <Inline space="space.100" alignBlock="center">
              <Button appearance="default" onClick={handleSeedDemo} isDisabled={seeding || loading}>
                {seeding ? 'Creating 5 Issues...' : 'Load Demo Sprint'}
              </Button>
              <Button appearance="subtle" onClick={loadAll} isDisabled={loading}>
                {loading ? 'Refreshing...' : 'Refresh Audit'}
              </Button>
            </Inline>
          </Inline>

          {report && (
            <Stack space="space.100">
              <Inline spread="space-between" alignBlock="center">
                <Inline space="space.150" alignBlock="center">
                  <Heading as="h2">Ship Confidence Score: {report.confidenceScore}%</Heading>
                  <Lozenge appearance={report.verdictTone} isBold>
                    {report.verdict}
                  </Lozenge>
                </Inline>
                <Text>Audited {report.totalIssues} active issues</Text>
              </Inline>
              <ProgressBar
                appearance={barAppearance(report.confidenceScore)}
                value={report.confidenceScore / 100}
              />
            </Stack>
          )}
        </Stack>
      </Box>

      {errorMsg && (
        <SectionMessage appearance="error" title="Action Error">
          <Text>{errorMsg}</Text>
        </SectionMessage>
      )}

      {bannerMsg && (
        <SectionMessage appearance="success" title="ShipGuard Updated">
          <Text>{bannerMsg}</Text>
        </SectionMessage>
      )}

      {report && report.totalIssues === 0 && (
        <SectionMessage appearance="information" title="This Jira project has no issues yet">
          <Stack space="space.100">
            <Text>
              Click below to automatically create 5 realistic sprint issues (mixing missing-context
              risks and ready tickets) so you can test ShipGuard AI immediately.
            </Text>
            <Button appearance="primary" onClick={handleSeedDemo} isDisabled={seeding}>
              {seeding ? 'Creating 5 Sample Issues...' : 'Load 5 Sample Sprint Issues'}
            </Button>
          </Stack>
        </SectionMessage>
      )}

      {/* KPI SUMMARY ROW */}
      {report && (
        <Inline space="space.200" shouldWrap>
          <Box xcss={kpiStyle}>
            <Stack space="space.050">
              <Text>Ready to Ship</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h2">{report.readyCount}</Heading>
                <Lozenge appearance="success">80–100%</Lozenge>
              </Inline>
            </Stack>
          </Box>
          <Box xcss={kpiStyle}>
            <Stack space="space.050">
              <Text>Needs Context</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h2">{report.cautionCount}</Heading>
                <Lozenge appearance="moved">55–79%</Lozenge>
              </Inline>
            </Stack>
          </Box>
          <Box xcss={kpiStyle}>
            <Stack space="space.050">
              <Text>High Risk</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h2">{report.highRiskCount}</Heading>
                <Lozenge appearance="removed">Blocker</Lozenge>
              </Inline>
            </Stack>
          </Box>
          <Box xcss={kpiStyle}>
            <Stack space="space.050">
              <Text>Open High Bugs</Text>
              <Inline space="space.100" alignBlock="center">
                <Heading as="h2">{report.openHighBugs}</Heading>
                <Badge appearance={report.openHighBugs > 0 ? 'important' : 'added'}>
                  {report.openHighBugs > 0 ? 'Hold' : 'Clear'}
                </Badge>
              </Inline>
            </Stack>
          </Box>
        </Inline>
      )}

      {/* ONE-CLICK CONFLUENCE RELEASE REPORT PUBLISHER */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading as="h3">Publish Executive Release Report to Confluence</Heading>
          <Inline space="space.150" alignBlock="end" shouldWrap>
            <Box>
              <Text>Release Label</Text>
              <Textfield
                value={releaseName}
                onChange={(e) => setReleaseName(e.target.value)}
                placeholder="v2.4 Sprint Release"
              />
            </Box>
            {spaces.length > 0 && (
              <Box>
                <Text>Confluence Space</Text>
                <Select
                  value={selectedSpace}
                  onChange={(opt) => setSelectedSpace(opt)}
                  options={spaces.map((sp) => ({
                    label: formatSpaceLabel(sp),
                    value: sp.key,
                  }))}
                />
              </Box>
            )}
            <Button appearance="primary" onClick={handlePublish} isDisabled={publishing}>
              {publishing ? 'Publishing...' : 'Publish Release Report'}
            </Button>
          </Inline>
          {publishedPage && (
            <SectionMessage appearance="success" title="Published to Confluence!">
              <Text>
                Created "{publishedPage.title}" in space {publishedPage.spaceName}.{' '}
                {publishedPage.webUi && <Link href={publishedPage.webUi}>Open Report Page</Link>}
              </Text>
            </SectionMessage>
          )}
        </Stack>
      </Box>

      {/* FILTERED ISSUE AUDIT TABLE */}
      <Box xcss={cardStyle}>
        <Tabs id="shipguard-tabs">
          <TabList>
            <Tab>Needs Attention ({needsAttention.length})</Tab>
            <Tab>All Issues ({allIssues.length})</Tab>
            <Tab>Ready to Ship ({readyIssues.length})</Tab>
          </TabList>
          <TabPanel>{makeTable(needsAttention)}</TabPanel>
          <TabPanel>{makeTable(allIssues)}</TabPanel>
          <TabPanel>{makeTable(readyIssues)}</TabPanel>
        </Tabs>
      </Box>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <ProjectRadarApp />
  </React.StrictMode>
);
