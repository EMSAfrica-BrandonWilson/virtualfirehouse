import React from 'react';
import { ApplianceBayDoors } from './ApplianceBayDoors';
import { communicationsChecklists } from './communicationsChecklistConfig';

export const Telephones: React.FC = () => <ApplianceBayDoors key="telephones" config={communicationsChecklists.telephones} />;
