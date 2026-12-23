import { StudentDetailView } from '@/features/students/student-detail';

export default async function AdminStudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StudentDetailView studentId={id} />;
}
