import { AiDisabledNotice } from '@components/AiDisabledNotice';
import { PageContainer } from '@components/PageContainer';

/** Shown when a user opens /chat while AI features are disabled. */
export const AiDisabledPage = () => (
  <PageContainer className={'gap-3 p-3 sm:gap-6 sm:p-6'}>
    <AiDisabledNotice className={'text-sm'} />
  </PageContainer>
);
