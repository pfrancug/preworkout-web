import type {
  IPipelineStep,
  ISystemStatus,
  PipelineStepStatus,
} from '@lib/api';

export interface StateChipProps {
  tone: PipelineStepStatus;
  label: string;
}

export interface ModelTagsProps {
  models: string[];
}

export interface SystemSectionProps {
  status: ISystemStatus;
}

export interface PipelineStepRowProps {
  step: IPipelineStep;
  index: number;
}

export interface ModelRow {
  name: string;
  roles: string[];
  tone: PipelineStepStatus;
  detail: string;
}

export interface InfoLineProps {
  label: string;
  value: string;
}
