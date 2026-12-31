export type CommunicationsKind = 'portable_radios' | 'telephones';
export type CommunicationsFrequency = 'daily' | 'weekly' | 'monthly';
export interface ChecklistItemDefinition { id: string; label: string }
export interface CommunicationsChecklistConfig {
  kind: CommunicationsKind;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  sourcePath: string;
  groups: { frequency: CommunicationsFrequency; title: string; items: readonly ChecklistItemDefinition[] }[];
}

export const communicationsChecklists: Record<CommunicationsKind, CommunicationsChecklistConfig> = {
  portable_radios: {
    kind: 'portable_radios', title: 'Portable Radios Checklist', image: '/images/ControlRoom.png', imageAlt: 'Emergency control room', sourcePath: '/control/ecc-checklists/two-way-radios',
    description: 'This checklist ensures all two-way radio communications equipment at the Emergency Control Centre is operational, properly maintained, and ready for critical emergency communications. Regular verification ensures reliable communication systems for coordinated emergency response operations.',
    groups: [
      { frequency: 'daily', title: 'Shift Change Equipment Check', items: [
        { id: 'radio_accounted', label: 'Verify all portable radios are accounted for and properly stored' },
        { id: 'battery_charge', label: 'Check battery charge levels on all units (minimum 80% required)' },
        { id: 'transmission', label: 'Test radio transmission and reception on all channels' },
        { id: 'programming', label: 'Verify proper channel programming and frequencies' },
        { id: 'antennas', label: 'Inspect antennas for damage or loose connections' },
        { id: 'emergency_alert', label: 'Test emergency alert and scan functions' },
        { id: 'base_repeater', label: 'Verify base station and repeater operations' },
        { id: 'audio', label: 'Check audio quality and volume controls' },
        { id: 'radio_backup', label: 'Test backup power systems for radio infrastructure' },
        { id: 'assignments', label: 'Document radio assignments and user check-out' }
      ] },
      { frequency: 'weekly', title: 'Weekly Maintenance Tasks', items: [
        { id: 'radio_cleaning', label: 'Clean all radio units and charging stations' },
        { id: 'spare_batteries', label: 'Verify spare batteries are fully charged and available' },
        { id: 'interoperability', label: 'Test interoperability with external agencies' },
        { id: 'inventory', label: 'Update radio inventory and equipment logs' },
        { id: 'coverage', label: 'Conduct range and coverage tests' },
        { id: 'defects', label: 'Report any defective units for repair or replacement' }
      ] }
    ]
  },
  telephones: {
    kind: 'telephones', title: 'Telephones Checklist', image: '/images/ControlRoom.png', imageAlt: 'Emergency control room', sourcePath: '/control/ecc-checklists/telephones',
    description: 'This checklist ensures all telephone communication systems at the Emergency Control Centre are operational and properly configured for emergency communications. Regular verification maintains reliable landline and VoIP systems essential for coordinated emergency response and external agency communications.',
    groups: [
      { frequency: 'daily', title: 'Daily System Check', items: [
        { id: 'dial_tone', label: 'Verify dial tone on all telephone lines (main and emergency lines)' },
        { id: 'calls', label: 'Test incoming and outgoing call functionality' },
        { id: 'hotlines', label: 'Check emergency hotline numbers and direct connect systems' },
        { id: 'caller_id', label: 'Verify caller ID and call logging systems are operational' },
        { id: 'conference', label: 'Test conference call capabilities and multi-line functions' },
        { id: 'voicemail', label: 'Check voicemail system access and message retrieval' },
        { id: 'telephone_backup', label: 'Verify backup telephone systems and redundant lines' },
        { id: 'transfer_hold', label: 'Test call transfer and hold functions' },
        { id: 'handsets', label: 'Inspect handsets, cords, and physical equipment condition' },
        { id: 'line_failures', label: 'Document all tests and report any line failures' }
      ] },
      { frequency: 'weekly', title: 'Weekly Verification Tasks', items: [
        { id: 'speed_dial', label: 'Test all speed dial and emergency contact numbers' },
        { id: 'directory', label: 'Verify telephone directory is current and accurate' },
        { id: 'voip_battery', label: 'Check battery backup systems for VoIP phones' },
        { id: 'satellite_phone', label: 'Test satellite phone systems if applicable' },
        { id: 'recording', label: 'Verify integration with call recording systems' },
        { id: 'telephone_cleaning', label: 'Clean all telephone equipment and consoles' },
        { id: 'contacts', label: 'Update emergency contact lists and post near telephones' }
      ] },
      { frequency: 'monthly', title: 'Monthly System Review', items: [
        { id: 'diagnostic', label: 'Conduct full system diagnostic with telecommunications provider' },
        { id: 'call_logs', label: 'Review call logs and system usage reports' },
        { id: 'failover', label: 'Test automatic failover systems and redundancy protocols' },
        { id: 'voip_network', label: 'Coordinate with IT to verify network infrastructure for VoIP' }
      ] }
    ]
  }
};

export function communicationsGroups(config: CommunicationsChecklistConfig, frequency: CommunicationsFrequency) {
  const index = config.groups.findIndex(group => group.frequency === frequency);
  if (index < 0) throw new Error('Invalid checklist frequency.');
  return config.groups.slice(0, index + 1);
}
