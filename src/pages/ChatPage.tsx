import { Chat } from '@components/ai/Chat';
import { PageContainer } from '@components/PageContainer';
import { useDataSet } from '@contexts/useDataSet';

export const ChatPage = () => {
  const { dataSet } = useDataSet();

  return (
    <PageContainer className={'h-full min-h-0 overflow-hidden'}>
      <Chat dataset={dataSet} variant={'page'} />
    </PageContainer>
  );
};
