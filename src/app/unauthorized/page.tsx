export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <h1 className="text-2xl font-semibold mb-2">Access Denied</h1>
        <p className="text-gray-600">You do not have permission to view this page.</p>
        <a href="/login" className="mt-4 inline-block text-blue-600 underline">Back to login</a>
      </div>
    </main>
  )
}
