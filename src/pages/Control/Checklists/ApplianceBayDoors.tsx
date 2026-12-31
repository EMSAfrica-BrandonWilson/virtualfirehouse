import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { supabase, isSupabaseFallback } from '../../../lib/supabase';
import { useAccountRole } from '../../../hooks/useAccountRole';
import { useAuth } from '../../../contexts/AuthContext';
import { getCompanyLogo } from '../../../utils/companyLogo';
import { isIncidentWorkflowReadOnly } from '../../../lib/accountAccess';
import { FormActions, FormButton, FormField, FormGrid, FormInput, FormLabel, FormPanel, FormSectionTitle, FormSelect, FormTextarea } from '../../../components/forms/FormDesignSystem';
import { dailyChecks, defaultChecklist, initialCheckState, isChecklistOperatorRank, monthlyChecks, thirdTuesday, type CheckType } from './applianceBayDoorChecks';
import { createApplianceBayDoorPdf, parseSavedChecklistDetail } from './applianceBayDoorPdf';
import { communicationsGroups, type CommunicationsChecklistConfig, type CommunicationsFrequency } from './communicationsChecklistConfig';

const MainContent = styled.main`
  margin: 10px;
  font-family: 'Segoe UI Variable Display', 'Poppins', Arial, sans-serif;
  font-size: 112.5%;
`;

const Section = styled.section`
  margin-bottom: 2rem;
`;

const FlexRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 20px;
  
  @media (max-width: 768px) {
    flex-direction: column;
  }
`;

const Column = styled.div`
  flex: 1;
  min-width: 0;
  vertical-align: top;
  text-align: left;
  
  @media (max-width: 768px) {
    width: 100% !important;
  }
`;

const ImageColumn = styled.div`
  width: 240px;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  
  @media (max-width: 768px) {
    width: 100% !important;
    justify-content: center;
    margin-top: 20px;
  }
`;

const Title = styled.h1`
  font-size: 2.2rem;
  color: #FF9900;
  font-weight: bold;
  margin-bottom: 10px;
`;

const Divider = styled.hr`
  width: 100%;
  border: 5px solid #FF9900;
  border-radius: 3px;
  margin: 15px 0;
`;

const Paragraph = styled.p`
  font-size: 125%;
  letter-spacing: 1.25px;
  line-height: 25px;
  text-align: justify;
  margin-bottom: 15px;
`;

const HeaderImage = styled.img`
  width: 224px;
  height: auto;
  max-width: 224px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
`;



const ChecklistCard = styled.div`
  background-color: white;
  border: 1px solid #C9D7E5;
  border-radius: 3px;
  padding: 20px;
  margin-bottom: 20px;
`;

const ChecklistGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 20px;
  
  @media (max-width: 992px) {
    grid-template-columns: 1fr;
  }
`;

const ChecklistItem = styled.div`
  padding: 10px 0;
`;

const SavedChecklistScroll = styled.div`
  max-height: 600px;
  overflow: auto;
  border: 1px solid #C9D7E5;
`;

const SavedChecklistTable = styled.table`
  width: 100%;
  min-width: 650px;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  background: white;

  th, td {
    padding: 10px;
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid #C9D7E5;
    overflow-wrap: anywhere;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: #e7f2fa;
    color: #0D659F;
  }

  th:last-child, td:last-child {
    text-align: right;
  }
`;

const ChecklistLabel = styled.label`
  display: flex;
  align-items: center;
  cursor: pointer;

  && {
    color: #000;
    font-weight: normal;
  }

  input {
    margin-right: 10px;
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    cursor: pointer;
  }
`;

interface Option {
  id: string;
  name: string;
}

interface StaffOption extends Option {
  rank: string;
}

interface SavedChecklist {
  id: string;
  completed_at: string;
  station_name: string;
  completed_by_name: string;
}

const CompletionTime: React.FC = () => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return <FormInput id="completion-time" value={now.toLocaleString()} readOnly aria-describedby="completion-time-help" />;
};

async function loadAllRows<T>(fetchPage: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await fetchPage(start, start + 999);
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No data was returned.');
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function loadChecklistOptions() {
  if (isSupabaseFallback) throw new Error('Database connection is not configured.');
  const { data: departments, error } = await supabase.from('02_admin_register_fd1_departments').select('id').eq('is_default', true).limit(2);
  if (error) throw new Error(error.message);
  if (!departments || departments.length !== 1) throw new Error('Exactly one default fire department must be configured.');
  const departmentId = departments[0].id;
  const [stationRows, rankRows] = await Promise.all([
    loadAllRows((start, end) => supabase.from('02_admin_register_fd3_stations').select('id, fire_station_name').eq('department_id', departmentId).order('fire_station_name').order('id').range(start, end)),
    loadAllRows((start, end) => supabase.from('02_admin_staff_9_ranks').select('id, name, code').order('id').range(start, end))
  ]);
  const eligibleRanks = rankRows.filter(isChecklistOperatorRank);
  const rankIds = eligibleRanks.map(rank => rank.id);
  const rankLabels = new Map([['FARO', 'ARO'], ['S-FARO', 'S-ARO']]);
  const ranks = new Map(eligibleRanks.map(rank => {
    const label = rankLabels.get(rank.code?.trim().toUpperCase() ?? '');
    if (!label) throw new Error('An eligible rank has no display label.');
    return [String(rank.id), label];
  }));
  const staffRows = rankIds.length === 0 ? [] : await loadAllRows((start, end) => supabase.from('02_admin_staff_1_registration')
    .select('staff_id, first_name, middle_name, last_name, rank_id').eq('fire_dept_id', departmentId).in('rank_id', rankIds)
    .order('first_name').order('staff_id').range(start, end));
  return {
    departmentId,
    stations: stationRows.map(row => ({ id: String(row.id), name: String(row.fire_station_name || '').trim() })).filter(row => row.name),
    staff: staffRows.map(row => {
      const rank = ranks.get(String(row.rank_id));
      if (!rank) throw new Error('An eligible staff member has an unknown rank.');
      return { id: String(row.staff_id), name: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ').trim(), rank };
    }).filter(row => row.name)
  };
}

export const ApplianceBayDoors: React.FC<{ config?: CommunicationsChecklistConfig }> = ({ config }) => {
  const navigate = useNavigate();
  const { userId, role, loading: roleLoading, error: roleError, refreshing: roleRefreshing } = useAccountRole();
  const readOnly = isIncidentWorkflowReadOnly(role, roleLoading || roleRefreshing, roleError);
  const { userProfile } = useAuth();
  const [checkType, setCheckType] = useState<CheckType | CommunicationsFrequency>(() => config ? 'daily' : defaultChecklist(new Date()));
  const initialCheckType = useRef(checkType);
  const [stationId, setStationId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [stations, setStations] = useState<Option[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const makeInitialChecks = (): Record<string, { checked: boolean; reason: string }> => config
    ? Object.fromEntries(config.groups.flatMap(group => group.items.map(item => [item.id, { checked: true, reason: '' }])))
    : initialCheckState();
  const [checks, setChecks] = useState(makeInitialChecks);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [success, setSuccess] = useState('');
  const [savedChecklists, setSavedChecklists] = useState<SavedChecklist[]>([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [savedError, setSavedError] = useState('');
  const [savedRevision, setSavedRevision] = useState(0);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [printError, setPrintError] = useState('');
  const draft = { checkType, stationId, staffId, checks };
  const currentState = useRef({ userId, readOnly, saving, draft });
  currentState.current = { userId, readOnly, saving, draft };
  const today = new Date();
  const dueDay = thirdTuesday(today.getFullYear(), today.getMonth() + 1);
  const scheduledDate = new Date(today.getFullYear(), today.getMonth(), dueDay).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

  useEffect(() => {
    let active = true;
    let request = 0;
    const loadOptions = async () => {
      const currentRequest = ++request;
      try {
        const options = await loadChecklistOptions();
        if (!active || currentRequest !== request) return;
        setStations(options.stations);
        setStaff(options.staff);
        setOptionsError('');
      } catch (loadError) {
        console.error('Failed to load checklist options:', loadError);
        if (active && currentRequest === request) {
          setOptionsError(`Unable to load stations and staff: ${loadError instanceof Error ? loadError.message : String(loadError)}`);
        }
      } finally {
        if (active && currentRequest === request) setLoading(false);
      }
    };
    void loadOptions();
    window.addEventListener('focus', loadOptions);
    const timer = window.setInterval(loadOptions, 30000);
    return () => { active = false; window.removeEventListener('focus', loadOptions); window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    let active = true;
    const loadSavedChecklists = async () => {
      setSavedLoading(true);
      setSavedError('');
      try {
        if (isSupabaseFallback) throw new Error('Database connection is not configured.');
        const rows = await loadAllRows((start, end) => {
          const query = supabase.from(config ? 'ecc_communications_checklists' : 'appliance_bay_door_checklists')
            .select('id, completed_at, station_name, completed_by_name');
          return (config ? query.eq('checklist_kind', config.kind) : query)
            .order('completed_at', { ascending: false }).order('id', { ascending: false }).range(start, end);
        });
        if (active) setSavedChecklists(rows);
      } catch (loadError) {
        console.error(`Failed to load saved ${config?.title ?? 'appliance bay door checklist'} records:`, loadError);
        if (active) setSavedError(`Unable to load saved checklists: ${loadError instanceof Error ? loadError.message : String(loadError)}`);
      } finally {
        if (active) setSavedLoading(false);
      }
    };
    void loadSavedChecklists();
    return () => { active = false; };
  }, [savedRevision, config]);

  const updateCheck = (id: string, checked: boolean) => {
    setChecks(previous => ({ ...previous, [id]: { ...previous[id], checked } }));
  };

  const printChecklist = async (id: string) => {
    if (readOnly || !userId || printingId || saving) return;
    const hasDraft = !!stationId || !!staffId || checkType !== initialCheckType.current || Object.values(checks).some(check => !check.checked || !!check.reason);
    if (hasDraft && !window.confirm('Opening the PDF will discard your unfinished checklist. Continue?')) return;
    setPrintError('');
    setPrintingId(id);
    try {
      const detailQuery = supabase.from(config ? 'ecc_communications_checklists' : 'appliance_bay_door_checklists')
        .select('id, completed_at, station_name, completed_by_name, check_type, results').eq('id', id);
      const [{ data, error: detailError }, logoBase64] = await Promise.all([
        (config ? detailQuery.eq('checklist_kind', config.kind) : detailQuery).single(),
        getCompanyLogo()
      ]);
      if (detailError) throw new Error(detailError.message);
      if (currentState.current.readOnly || currentState.current.userId !== userId) throw new Error('Your access changed. Please try again.');
      if (currentState.current.saving) throw new Error('Wait for the checklist to finish saving before opening the PDF.');
      const latest = currentState.current.draft;
      if ((latest.checkType !== draft.checkType || latest.stationId !== draft.stationId || latest.staffId !== draft.staffId || latest.checks !== draft.checks) &&
          !window.confirm('Your unfinished checklist changed while the PDF was loading. Opening it will discard those changes. Continue?')) return;
      const detail = parseSavedChecklistDetail(data);
      const doc = createApplianceBayDoorPdf(detail, {
        title: config?.title,
        frequencyTitle: config?.groups.find(group => group.frequency === detail.check_type)?.title,
        logoBase64,
        currentUser: { profile: userProfile }
      });
      const key = `pdf_${config?.kind ?? 'appliance_bay_door'}_${id}`;
      sessionStorage.setItem(key, doc.output('datauristring'));
      sessionStorage.setItem('pdf_source_section', '/control/ecc-checklists');
      sessionStorage.setItem('pdf_source_path', config?.sourcePath ?? '/control/ecc-checklists/appliance-bay-doors');
      navigate(`/pdf-viewer/${encodeURIComponent(key)}`);
    } catch (pdfError) {
      console.error(`Failed to generate ${config?.title ?? 'appliance bay door checklist'} PDF:`, pdfError);
      setPrintError(`Unable to open the checklist PDF: ${pdfError instanceof Error ? pdfError.message : String(pdfError)}`);
    } finally {
      setPrintingId(null);
    }
  };

  const saveChecklist = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || saving || printingId || !checkType) return;
    const selectedItems = config
      ? communicationsGroups(config, checkType).flatMap(group => group.items)
      : checkType === 'monthly' ? [...dailyChecks, ...monthlyChecks] : [...dailyChecks];
    const results = selectedItems.map(item => ({
      id: item.id, label: item.label, checked: checks[item.id].checked,
      reason: checks[item.id].checked ? null : checks[item.id].reason.trim()
    }));
    if (results.some(result => !result.checked && !result.reason)) {
      setError('Provide a reason for every unchecked item.');
      return;
    }
    const station = stations.find(item => item.id === stationId);
    const member = staff.find(item => item.id === staffId);
    if (!station || !member) {
      setError('Select a fire station and the staff member who completed the check.');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const currentOptions = await loadChecklistOptions();
      const currentStation = currentOptions.stations.find(item => item.id === station.id);
      const currentMember = currentOptions.staff.find(item => item.id === member.id);
      if (!currentStation || !currentMember) {
        setStations(currentOptions.stations);
        setStaff(currentOptions.staff);
        throw new Error('The selected station or staff member is no longer eligible for the current fire department. Please select again.');
      }
      const { data, error: saveError } = await supabase.from(config ? 'ecc_communications_checklists' : 'appliance_bay_door_checklists').insert({
        ...(config ? { checklist_kind: config.kind } : {}),
        check_type: checkType,
        station_id: Number(currentStation.id),
        station_name: currentStation.name,
        completed_by_staff_id: Number(currentMember.id),
        completed_by_name: currentMember.name,
        results
      }).select('completed_at').single();
      if (saveError) throw new Error(saveError.message);
      if (!data?.completed_at) throw new Error('The saved completion time was not returned.');
      setSuccess(`Checklist saved for ${station.name}, completed by ${member.name} on ${new Date(data.completed_at).toLocaleString()}.`);
      const nextCheckType = config ? 'daily' : defaultChecklist(new Date());
      initialCheckType.current = nextCheckType;
      setCheckType(nextCheckType);
      setStationId('');
      setStaffId('');
      setChecks(makeInitialChecks());
      setSavedRevision(revision => revision + 1);
    } catch (saveError) {
      console.error(`Failed to save ${config?.title ?? 'appliance bay door checklist'}:`, saveError);
      setError(`Unable to save the checklist: ${saveError instanceof Error ? saveError.message : String(saveError)}`);
    } finally {
      setSaving(false);
    }
  };

  const renderChecks = (items: ReadonlyArray<{ id: string; label: string }>) => (
    <ChecklistCard>
      <ChecklistGrid>
        {items.map(item => (
          <ChecklistItem key={item.id}>
            <ChecklistLabel>
              <input type="checkbox" checked={checks[item.id].checked} disabled={saving} onChange={event => updateCheck(item.id, event.target.checked)} />
              {item.label}
            </ChecklistLabel>
            {!checks[item.id].checked && (
              <FormField style={{ marginTop: '10px' }}>
                <FormLabel htmlFor={`reason-${item.id}`}>Reason for unchecked item *</FormLabel>
                <FormTextarea id={`reason-${item.id}`} required disabled={saving} value={checks[item.id].reason} onChange={event => setChecks(previous => ({ ...previous, [item.id]: { ...previous[item.id], reason: event.target.value } }))} />
              </FormField>
            )}
          </ChecklistItem>
        ))}
      </ChecklistGrid>
    </ChecklistCard>
  );

  return (
    <MainContent aria-label="Main content">
      <Section aria-labelledby="bay-doors-title">
        <div style={{ marginTop: '10px' }}>
          <FlexRow>
            <Column>
              <Title id="bay-doors-title">
                {config?.title ?? 'Appliance Bay Doors Checklist'}
              </Title>
              <Divider aria-hidden="true" />
              <Paragraph>
                {config?.description ?? 'This checklist supports the operation, maintenance, and safety verification of appliance bay doors at the selected fire station. Regular checks help ensure doors are functional, safe, and ready for emergency response deployment.'}
              </Paragraph>
            </Column>
            <ImageColumn>
              <HeaderImage
                src={config?.image ?? '/images/FireStation2.jpg'}
                alt={config?.imageAlt ?? 'Fire station'}
              />
            </ImageColumn>
          </FlexRow>

          {readOnly ? <p role="status">Read-only access: {config ? config.title.toLowerCase() : 'appliance bay door checklists'} cannot be completed by this account.</p> : <FormPanel>
            <form onSubmit={saveChecklist}>
              <FormGrid $columns={2}>
                <FormField>
                  <FormLabel htmlFor="check-type">Checklist *</FormLabel>
                  <FormSelect id="check-type" value={checkType} onChange={event => { const value = event.target.value; if ((value === 'daily' || value === 'monthly' || value === 'weekly') && (!config || config.groups.some(group => group.frequency === value))) setCheckType(value); }} required disabled={saving}>
                    {config ? config.groups.map(group => <option key={group.frequency} value={group.frequency}>{group.title}</option>) : <>
                      <option value="daily">Daily Operational Checklist</option>
                      <option value="monthly">Monthly Maintenance Checklist</option>
                    </>}
                  </FormSelect>
                </FormField>
                <FormField>
                  <FormLabel htmlFor="completion-time">Completion Date and Time</FormLabel>
                  <CompletionTime />
                  <small id="completion-time-help">Current local time; the completion time is recorded by the server when saved.</small>
                </FormField>
                <FormField>
                  <FormLabel htmlFor="station">Fire Station *</FormLabel>
                  <FormSelect id="station" value={stationId} onChange={event => setStationId(event.target.value)} required disabled={loading || saving}>
                    <option value="">{loading ? 'Loading stations...' : 'Select fire station...'}</option>
                    {stationId && !stations.some(station => station.id === stationId) && <option value={stationId} disabled>Previously selected station is no longer available</option>}
                    {stations.map(station => <option key={station.id} value={station.id}>{station.name}</option>)}
                  </FormSelect>
                </FormField>
                <FormField>
                  <FormLabel htmlFor="completed-by">Completed By *</FormLabel>
                  <FormSelect id="completed-by" value={staffId} onChange={event => setStaffId(event.target.value)} required disabled={loading || saving}>
                    <option value="">{loading ? 'Loading staff...' : 'Select staff member...'}</option>
                    {staffId && !staff.some(member => member.id === staffId) && <option value={staffId} disabled>Previously selected staff member is no longer available</option>}
                    {staff.map(member => <option key={member.id} value={member.id}>{member.rank} - {member.name}</option>)}
                  </FormSelect>
                </FormField>
              </FormGrid>
              {!config && <p>Monthly maintenance is scheduled for the third Tuesday of each month. This month: {scheduledDate}.</p>}
              {checkType && <>
                {config ? communicationsGroups(config, checkType).map(group => <React.Fragment key={group.frequency}>
                  <FormSectionTitle>{group.title}</FormSectionTitle>
                  {renderChecks(group.items)}
                </React.Fragment>) : <>
                  <FormSectionTitle>Daily Operational Checklist</FormSectionTitle>
                  {renderChecks(dailyChecks)}
                  {checkType === 'monthly' && <>
                    <FormSectionTitle>Monthly Maintenance Checklist</FormSectionTitle>
                    {renderChecks(monthlyChecks)}
                  </>}
                </>}
                <p>Uncheck any item that did not pass and provide a reason.</p>
              </>}
              {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
              {optionsError && <p role="alert" style={{ color: '#b42318' }}>{optionsError}</p>}
              {!loading && !optionsError && stations.length === 0 && <p role="alert">No fire stations are available for the current fire department.</p>}
              {!loading && !optionsError && staff.length === 0 && <p role="alert">No FARO or S-FARO staff are available for the current fire department.</p>}
              {!optionsError && ((stationId && !stations.some(station => station.id === stationId)) || (staffId && !staff.some(member => member.id === staffId))) && <p role="alert">A selected station or staff member is no longer available. Please select again.</p>}
              {success && <p role="status">{success}</p>}
              <FormActions>
                <FormButton type="submit" disabled={loading || saving || !!printingId || !checkType || stations.length === 0 || staff.length === 0}>{saving ? 'Saving...' : 'Complete Checklist'}</FormButton>
              </FormActions>
            </form>
          </FormPanel>}
          <FormPanel as="section" aria-labelledby="saved-checklists-title">
            <FormSectionTitle id="saved-checklists-title">Saved Checklists</FormSectionTitle>
            {savedLoading && <p role="status">Loading saved checklists...</p>}
            {savedError && <div role="alert">
              <p>{savedError}</p>
              <FormButton type="button" onClick={() => setSavedRevision(revision => revision + 1)}>Retry</FormButton>
            </div>}
            {!savedLoading && !savedError && savedChecklists.length === 0 && <p>No saved checklists yet.</p>}
            {printError && <p role="alert">{printError}</p>}
            {savedChecklists.length > 0 && <SavedChecklistScroll>
              <SavedChecklistTable aria-label="Saved checklists">
                <colgroup><col style={{ width: '27%' }} /><col style={{ width: '23%' }} /><col style={{ width: '38%' }} /><col style={{ width: '12%' }} /></colgroup>
                <thead><tr>
                  <th scope="col">Date and Time</th><th scope="col">Fire Station</th><th scope="col">Completed By</th><th scope="col">Print</th>
                </tr></thead>
                <tbody>{savedChecklists.map(checklist => <tr key={checklist.id}>
                  <td><time dateTime={checklist.completed_at}>{new Date(checklist.completed_at).toLocaleString()}</time></td>
                  <td>{checklist.station_name}</td>
                  <td>{checklist.completed_by_name}</td>
                  <td><FormButton type="button" disabled={readOnly || !userId || !!printingId || saving} onClick={() => void printChecklist(checklist.id)} aria-label={`Print checklist for ${checklist.station_name}, ${new Date(checklist.completed_at).toLocaleString()}`}>
                    {printingId === checklist.id ? 'Opening...' : 'Print'}
                  </FormButton></td>
                </tr>)}</tbody>
              </SavedChecklistTable>
            </SavedChecklistScroll>}
            {readOnly && savedChecklists.length > 0 && <p>Read-only accounts cannot print checklists.</p>}
          </FormPanel>
        </div>
      </Section>
    </MainContent>
  );
};
