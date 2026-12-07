import type { SystemSectionProps } from './types';

import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@components/ui/table';
import { EM_DASH } from '@constants/display';
import { useTranslation } from 'react-i18next';

import { ModelTags } from './ModelTags';

/** Which model answers which task, and how (tools, steps, output, data). */
export const TaskTable = ({ status }: SystemSectionProps) => {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('system.tasks.title')}</CardTitle>

        <p className={'text-sm text-muted-foreground'}>
          {t('system.tasks.description', {
            provider: t(`chat.provider.${status.provider}`),
            model: status.activeModel ?? EM_DASH,
          })}
        </p>
      </CardHeader>

      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('system.tasks.task')}</TableHead>
              <TableHead>{t('system.tasks.model')}</TableHead>
              <TableHead>{t('system.tasks.mode')}</TableHead>
              <TableHead>{t('system.tasks.data')}</TableHead>
              <TableHead>{t('system.tasks.savedTo')}</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {status.tasks.map((task) => (
              <TableRow key={task.task}>
                <TableCell className={'font-medium'}>
                  {t(`system.tasks.names.${task.task}`)}
                </TableCell>

                <TableCell>
                  <ModelTags models={[status.activeModel ?? EM_DASH]} />
                </TableCell>

                <TableCell
                  className={'text-xs tabular-nums text-muted-foreground'}
                >
                  {t('system.tasks.modeValue', {
                    output: t(`system.tasks.output.${task.output}`),
                    tools: task.tools
                      ? t('system.tasks.toolsSteps', { steps: task.maxSteps })
                      : t('system.tasks.noTools'),
                    temperature: task.temperature,
                  })}
                </TableCell>

                <TableCell className={'max-w-72'}>
                  <ModelTags models={task.prefetch} />
                </TableCell>

                <TableCell className={'text-xs text-muted-foreground'}>
                  {task.savedTo}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};
