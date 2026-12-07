import type { IRow } from '@app-types/types';
import type { ChartConfig } from '@components/ui/types';

import { Badge } from '@components/ui/badge';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@components/ui/chart';
import { Skeleton } from '@components/ui/skeleton';
import { recentCalendarDays, toDateKey } from '@lib/diary';
import { dateFormatter } from '@lib/utils';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, AreaChart, XAxis, YAxis } from 'recharts';

interface Props {
  data: IRow[] | null;
  days?: number;
  value: 'kcal' | 'protein' | 'weight' | 'fat' | 'carbs';
}

const textMap: Record<Props['value'], { titleKey: string; unit: string }> = {
  carbs: { titleKey: 'dashboard.charts.carbs', unit: 'g' },
  fat: { titleKey: 'dashboard.charts.fat', unit: 'g' },
  kcal: { titleKey: 'dashboard.charts.calories', unit: 'kcal' },
  protein: { titleKey: 'dashboard.charts.protein', unit: 'g' },
  weight: { titleKey: 'dashboard.charts.weight', unit: 'kg' },
};

/** Macros keep their palette colours; kcal and weight use the chart series. */
const colorMap: Record<Props['value'], string> = {
  carbs: 'var(--macro-carbs)',
  fat: 'var(--macro-fat)',
  kcal: 'var(--chart-1)',
  protein: 'var(--macro-protein)',
  weight: 'var(--chart-2)',
};

export const SparkChart = memo(function SparkChart({
  data,
  days = 14,
  value,
}: Props) {
  const { t } = useTranslation();
  const [showTooltip, setShowTooltip] = useState(false);
  const chartConfig = useMemo(
    () =>
      ({
        [value]: {
          label: t(textMap[value].titleKey),
          color: colorMap[value],
        },
      }) satisfies ChartConfig,
    [value, t],
  );

  const windowDays = useMemo(() => recentCalendarDays(days), [days]);

  const rowsByDate = useMemo(() => {
    const map = new Map<string, IRow>();
    if (!data) {
      return map;
    }
    const sorted = [...data].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
    for (const row of sorted) {
      map.set(toDateKey(row.date), row);
    }

    return map;
  }, [data]);

  const windowRows = useMemo(
    () => windowDays.map((date) => rowsByDate.get(toDateKey(date)) ?? null),
    [windowDays, rowsByDate],
  );

  const chartData = useMemo(
    () =>
      windowDays.map((date, index) => {
        const raw = windowRows[index]?.[value];

        return {
          date: dateFormatter.format(date),
          [value]: raw ?? null,
        };
      }),
    [windowDays, windowRows, value],
  );

  const valuesInWindow = useMemo(
    () =>
      windowRows
        .map((row) => (row ? row[value] : null))
        .filter((v): v is number => v !== null),
    [windowRows, value],
  );

  const { minValue, maxValue } = useMemo(() => {
    if (valuesInWindow.length === 0) {
      return { minValue: 0, maxValue: 0 };
    }
    const min = Math.min(...valuesInWindow);
    const max = Math.max(...valuesInWindow);
    const padding = value === 'weight' ? 1 : 50;

    return {
      minValue: min * 0.99 - padding,
      maxValue: max * 1.01 + padding,
    };
  }, [valuesInWindow, value]);

  const isWeight = value === 'weight';

  const displayValue = useMemo(() => {
    const sum = valuesInWindow.reduce((acc, v) => acc + v, 0);
    const avg = valuesInWindow.length > 0 ? sum / valuesInWindow.length : 0;
    const formatted = avg.toFixed(1);

    return formatted.endsWith('.0') ? formatted.slice(0, -2) : formatted;
  }, [valuesInWindow]);

  const weightRange = useMemo(() => {
    if (!isWeight) {
      return null;
    }
    const firstValid = windowRows.find((row) => row?.weight != null)?.weight;
    const lastValid = [...windowRows]
      .reverse()
      .find((row) => row?.weight != null)?.weight;
    const fmt = (v: number) => {
      const s = v.toFixed(1);

      return s.endsWith('.0') ? s.slice(0, -2) : s;
    };

    return {
      first: firstValid != null ? fmt(firstValid) : '0',
      last: lastValid != null ? fmt(lastValid) : '0',
    };
  }, [windowRows, isWeight]);

  const valueDifference = useMemo(() => {
    if (valuesInWindow.length === 0) {
      return 0;
    }
    const firstValidValue = windowRows.find((row) => row?.[value] != null)?.[
      value
    ];
    const lastValidValue = [...windowRows]
      .reverse()
      .find((row) => row?.[value] != null)?.[value];

    return firstValidValue != null && lastValidValue != null
      ? lastValidValue - firstValidValue
      : 0;
  }, [windowRows, valuesInWindow.length, value]);

  const text = textMap[value];
  const gradientId = `fill-${value}`;
  // `data` is null only until the diary loads (MainPage passes it through
  // untouched); show a neutral placeholder instead of a false zero.
  const isLoading = data === null;

  return (
    <Card
      className={
        '@container/card bg-card overflow-hidden py-3 shadow-xs lg:py-6'
      }
    >
      <CardHeader className={'gap-1 px-3 pb-2 lg:px-6'}>
        <div className={'flex w-full items-start gap-2'}>
          <CardDescription className={'flex flex-1 flex-col'}>
            <span>{t(text.titleKey)}</span>
            <span className={'text-[11px] text-muted-foreground/60'}>
              {isWeight
                ? t('dashboard.charts.dayChange', { days })
                : t('dashboard.charts.dayAvg', { days })}
            </span>
          </CardDescription>

          {isWeight && valueDifference !== 0 && (
            <Badge className={'whitespace-nowrap text-xs'} variant={'outline'}>
              {valueDifference > 0 ? (
                <TrendingUp className={'text-warning'} />
              ) : (
                <TrendingDown className={'text-success'} />
              )}
              {valueDifference > 0 ? '+' : ''}
              {valueDifference.toFixed(1).replace(/\.0$/, '')}
              {text.unit}
            </Badge>
          )}
        </div>

        <CardTitle className={'text-2xl font-semibold tabular-nums'}>
          {isLoading ? (
            <>
              <Skeleton className={'h-7 w-24'} />
              <span className={'sr-only'}>{t('common.loading')}</span>
            </>
          ) : (
            <>
              {isWeight && weightRange ? (
                <>
                  <span className={'text-muted-foreground'}>
                    {`${weightRange.first} - `}
                  </span>
                  {`${weightRange.last} `}
                </>
              ) : (
                displayValue
              )}
              <span className={'text-sm font-normal text-muted-foreground'}>
                {text.unit}
              </span>
            </>
          )}
        </CardTitle>
      </CardHeader>

      <div
        className={'relative px-2 pb-2 lg:px-4 lg:pb-3'}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
      >
        <ChartContainer className={'h-[48px] w-full'} config={chartConfig}>
          <AreaChart
            accessibilityLayer
            data={chartData}
            margin={{ left: 0, right: 0, top: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient
                id={gradientId}
                x1={'0'}
                x2={'0'}
                y1={'0'}
                y2={'1'}
              >
                <stop
                  offset={'0%'}
                  stopColor={colorMap[value]}
                  stopOpacity={0.4}
                />

                <stop
                  offset={'100%'}
                  stopColor={colorMap[value]}
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>

            <XAxis hide dataKey={'date'} />

            <YAxis hide domain={[minValue, maxValue]} />

            <ChartTooltip
              active={showTooltip ? undefined : false}
              content={<ChartTooltipContent indicator={'line'} />}
              cursor={false}
            />

            <Area
              connectNulls={false}
              dataKey={value}
              fill={`url(#${gradientId})`}
              stroke={colorMap[value]}
              strokeWidth={2}
              type={'monotone'}
              dot={
                isWeight
                  ? { fill: colorMap[value], r: 2, strokeWidth: 0 }
                  : false
              }
            />
          </AreaChart>
        </ChartContainer>

        {isLoading && (
          <Skeleton
            className={
              'absolute inset-x-2 bottom-2 h-[48px] lg:inset-x-4 lg:bottom-3'
            }
          />
        )}
      </div>
    </Card>
  );
});
