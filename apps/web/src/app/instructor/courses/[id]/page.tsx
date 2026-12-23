import { CourseStudio } from '@/features/courses/course-studio';

export default async function InstructorCourseStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CourseStudio courseId={id} portal="instructor" />;
}
