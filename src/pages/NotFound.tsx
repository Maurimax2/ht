import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState } from '@/components/ui/primitives';
import { Page } from '@/components/ui/layout';

export default function NotFound() {
  const navigate = useNavigate();
  return (
    <Page>
      <Card padded={false} className="mt-8">
        <EmptyState
          icon="search"
          title="This screen doesn't exist"
          body="The link may be out of date. Everything else is where you left it."
          action={
            <Button variant="primary" onClick={() => navigate('/')}>
              Go to your dashboard
            </Button>
          }
        />
      </Card>
    </Page>
  );
}
