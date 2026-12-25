import type { PersonFormDialogProps, PersonFormValues } from './types';
import type { ChangeEvent, FormEvent } from 'react';

import { Button } from '@components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@components/ui/dialog';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { RadioGroup, RadioGroupItem } from '@components/ui/radio-group';
import { Loader2, Save } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ageFromBirthDate,
  birthDateError,
  isoToday,
} from '../../../shared/age';

const emptyValues: PersonFormValues = {
  name: '',
  birthDate: '',
  height: '',
  sex: '',
};

/** Create / edit a person's profile (name, sex, birth date, height). */
export const PersonFormDialog = ({
  open,
  person,
  onOpenChange,
  onSubmit,
}: PersonFormDialogProps) => {
  const { t } = useTranslation();
  const [values, setValues] = useState<PersonFormValues>(
    person
      ? {
          name: person.name,
          birthDate: person.birthDate ?? '',
          height: person.height,
          sex: person.sex,
        }
      : emptyValues,
  );
  const [isSaving, setIsSaving] = useState(false);

  const isEdit = !!person;
  // An unchanged stored date never blocks saving the other fields.
  const birthDateIssue =
    values.birthDate && values.birthDate !== person?.birthDate
      ? birthDateError(values.birthDate)
      : null;
  const canSave =
    values.name.trim().length > 0 && !isSaving && birthDateIssue === null;
  const computedAge = values.birthDate
    ? ageFromBirthDate(values.birthDate)
    : null;

  const handleChange = (field: keyof PersonFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave) {
      return;
    }
    setIsSaving(true);
    try {
      await onSubmit({ ...values, name: values.name.trim() });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form className={'space-y-4'} onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {isEdit ? t('admin.form.editTitle') : t('admin.form.createTitle')}
            </DialogTitle>

            <DialogDescription>{t('admin.form.description')}</DialogDescription>
          </DialogHeader>

          <div className={'space-y-2'}>
            <Label htmlFor={'person-name'}>{t('settings.fields.name')}</Label>

            <Input
              autoFocus
              id={'person-name'}
              placeholder={t('settings.fields.namePlaceholder')}
              value={values.name}
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                handleChange('name', e.target.value)
              }
            />
          </div>

          <div className={'space-y-3'}>
            <Label>{t('settings.fields.sex')}</Label>

            <RadioGroup
              className={'flex gap-4'}
              onValueChange={(value: string) => handleChange('sex', value)}
              value={values.sex}
            >
              <div className={'flex items-center space-x-2'}>
                <RadioGroupItem id={'person-sex-male'} value={'male'} />

                <Label
                  className={'font-normal cursor-pointer'}
                  htmlFor={'person-sex-male'}
                >
                  {t('settings.fields.male')}
                </Label>
              </div>

              <div className={'flex items-center space-x-2'}>
                <RadioGroupItem id={'person-sex-female'} value={'female'} />

                <Label
                  className={'font-normal cursor-pointer'}
                  htmlFor={'person-sex-female'}
                >
                  {t('settings.fields.female')}
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className={'grid gap-4 sm:grid-cols-2'}>
            <div className={'space-y-2'}>
              <Label htmlFor={'person-birth-date'}>
                {t('settings.fields.birthDate')}
              </Label>

              <Input
                id={'person-birth-date'}
                max={isoToday()}
                min={'1900-01-01'}
                type={'date'}
                value={values.birthDate}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  handleChange('birthDate', e.target.value)
                }
              />

              {birthDateIssue ? (
                <p className={'text-destructive text-sm'}>
                  {t('settings.fields.birthDateInvalid')}
                </p>
              ) : computedAge !== null ? (
                <p className={'text-muted-foreground text-sm'}>
                  {t('settings.fields.birthDateAge', { age: computedAge })}
                </p>
              ) : null}
            </div>

            <div className={'space-y-2'}>
              <Label htmlFor={'person-height'}>
                {t('settings.fields.height')}
              </Label>

              <Input
                id={'person-height'}
                max={'300'}
                min={'50'}
                placeholder={t('settings.fields.heightPlaceholder')}
                type={'number'}
                value={values.height}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  handleChange('height', e.target.value)
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type={'button'}
              variant={'outline'}
            >
              {t('common.cancel')}
            </Button>

            <Button disabled={!canSave} type={'submit'}>
              {isSaving ? (
                <Loader2 className={'mr-2 h-4 w-4 animate-spin'} />
              ) : (
                <Save className={'mr-2 h-4 w-4'} />
              )}
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
