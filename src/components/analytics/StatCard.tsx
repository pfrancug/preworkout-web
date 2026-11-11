import type { StatCardProps } from './types';

import { TermText } from '@components/training/TermText';
import { Card, CardContent } from '@components/ui/card';
import { EM_DASH } from '@constants/display';

export const StatCard = ({
  title,
  icon: Icon,
  value,
  lines,
}: StatCardProps) => (
  <Card className={'gap-2 py-4'}>
    <CardContent className={'space-y-1 px-4'}>
      <div className={'flex items-center gap-2 text-sm text-muted-foreground'}>
        <Icon className={'h-4 w-4'} />
        {title}
      </div>

      <p className={'text-2xl font-semibold tabular-nums'}>
        {value ?? EM_DASH}
      </p>

      {lines
        .filter((line): line is string => !!line)
        .map((line) => (
          <p className={'text-xs text-muted-foreground'} key={line}>
            <TermText text={line} />
          </p>
        ))}
    </CardContent>
  </Card>
);
