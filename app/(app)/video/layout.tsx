export default function VideoLayout({ children }: LayoutProps<"/video">) {
  return <div className="flex min-h-0 flex-1 gap-3 px-4 pt-1 pb-4">{children}</div>
}
