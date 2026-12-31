import React from 'react';
import { ApplianceBayDoors } from './ApplianceBayDoors';
import { communicationsChecklists } from './communicationsChecklistConfig';

export const TwoWayRadios: React.FC = () => <ApplianceBayDoors key="portable_radios" config={communicationsChecklists.portable_radios} />;
