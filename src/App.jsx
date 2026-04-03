import { useEffect, useMemo, useRef, useState } from 'react'
import { Stage, Layer, Line, Image as KonvaImage, Transformer, Rect } from 'react-konva'
import './App.css'

const BOARD_WIDTH = 2200
const BOARD_HEIGHT = 1400

function createPage(name = 'Page') {
  return {
    id: crypto.randomUUID(),
    name,
    lines: [],
    images: [],
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function EditableImage({ shapeProps, isSelected, onSelect, onChange, imageRefs }) {
  const [image, setImage] = useState(null)

  useEffect(() => {
    const img = new window.Image()
    img.src = shapeProps.src
    img.onload = () => setImage(img)
  }, [shapeProps.src])

  return (
    <KonvaImage
      image={image}
      x={shapeProps.x}
      y={shapeProps.y}
      width={shapeProps.width}
      height={shapeProps.height}
      draggable
      onClick={onSelect}
      onTap={onSelect}
      ref={(node) => {
        if (node) imageRefs.current[shapeProps.id] = node
      }}
      onDragEnd={(e) => {
        onChange({
          x: e.target.x(),
          y: e.target.y(),
        })
      }}
      onTransformEnd={(e) => {
        const node = e.target
        const scaleX = node.scaleX()
        const scaleY = node.scaleY()

        node.scaleX(1)
        node.scaleY(1)

        onChange({
          x: node.x(),
          y: node.y(),
          width: Math.max(30, node.width() * scaleX),
          height: Math.max(30, node.height() * scaleY),
        })
      }}
      stroke={isSelected ? '#2563eb' : undefined}
      strokeWidth={isSelected ? 1 : 0}
    />
  )
}

export default function App() {
  const stageRef = useRef(null)
  const transformerRef = useRef(null)
  const imageRefs = useRef({})

  const [pages, setPages] = useState(() => {
    const saved = localStorage.getItem('wb-pages')
    if (saved) return JSON.parse(saved)
    return [createPage('Page 1')]
  })

  const [currentPageId, setCurrentPageId] = useState(() => {
    return localStorage.getItem('wb-current-page') || null
  })

  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState('#111111')
  const [strokeWidth, setStrokeWidth] = useState(3)
  const [isDrawing, setIsDrawing] = useState(false)
  const [selectedImageId, setSelectedImageId] = useState(null)

  const [history, setHistory] = useState([])
  const [historyStep, setHistoryStep] = useState(-1)

  const currentPage = useMemo(() => {
    return pages.find((p) => p.id === currentPageId) || pages[0]
  }, [pages, currentPageId])

  useEffect(() => {
    if (!currentPageId && pages.length) {
      setCurrentPageId(pages[0].id)
    }
  }, [currentPageId, pages])

  useEffect(() => {
    localStorage.setItem('wb-pages', JSON.stringify(pages))
  }, [pages])

  useEffect(() => {
    if (currentPageId) {
      localStorage.setItem('wb-current-page', currentPageId)
    }
  }, [currentPageId])

  useEffect(() => {
    if (!history.length && pages.length) {
      const first = clone(pages)
      setHistory([first])
      setHistoryStep(0)
    }
  }, [history.length, pages])

  useEffect(() => {
    if (!transformerRef.current) return
    const selectedNode = imageRefs.current[selectedImageId]
    if (selectedNode) {
      transformerRef.current.nodes([selectedNode])
    } else {
      transformerRef.current.nodes([])
    }
    transformerRef.current.getLayer()?.batchDraw()
  }, [selectedImageId, currentPage])

  useEffect(() => {
    const handlePaste = (event) => {
      const items = event.clipboardData?.items || []

      for (const item of items) {
        if (!item.type.startsWith('image/')) continue

        const file = item.getAsFile()
        if (!file || !currentPage) continue

        const reader = new FileReader()
        reader.onload = () => {
          const src = reader.result
          const img = new window.Image()

          img.onload = () => {
            const maxWidth = 500
            const scale = img.width > maxWidth ? maxWidth / img.width : 1

            const newImage = {
              id: crypto.randomUUID(),
              src,
              x: 120,
              y: 120,
              width: img.width * scale,
              height: img.height * scale,
            }

            applyPagesUpdate((prev) =>
              prev.map((page) =>
                page.id === currentPage.id
                  ? { ...page, images: [...page.images, newImage] }
                  : page
              )
            )

            setSelectedImageId(newImage.id)
          }

          img.src = src
        }

        reader.readAsDataURL(file)
        event.preventDefault()
        break
      }
    }

    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [currentPage, historyStep, history])

  function saveHistory(nextPages) {
    const trimmed = history.slice(0, historyStep + 1)
    const snapshot = clone(nextPages)
    const newHistory = [...trimmed, snapshot]
    setHistory(newHistory)
    setHistoryStep(newHistory.length - 1)
  }

  function applyPagesUpdate(updater) {
    setPages((prev) => {
      const next = updater(prev)
      saveHistory(next)
      return next
    })
  }

  function updateCurrentPage(updater) {
    applyPagesUpdate((prev) =>
      prev.map((page) => (page.id === currentPage.id ? updater(page) : page))
    )
  }

  function handleMouseDown(e) {
    const clickedOnEmpty = e.target === e.target.getStage()
    if (clickedOnEmpty) {
      setSelectedImageId(null)
    }

    if (tool !== 'pen' && tool !== 'eraser') return

    setIsDrawing(true)
    const pos = e.target.getStage().getPointerPosition()

    setPages((prev) =>
      prev.map((page) =>
        page.id === currentPage.id
          ? {
              ...page,
              lines: [
                ...page.lines,
                {
                  id: crypto.randomUUID(),
                  tool,
                  color,
                  strokeWidth,
                  points: [pos.x, pos.y],
                },
              ],
            }
          : page
      )
    )
  }

  function handleMouseMove(e) {
    if (!isDrawing || (tool !== 'pen' && tool !== 'eraser')) return

    const stage = e.target.getStage()
    const point = stage.getPointerPosition()

    setPages((prev) =>
      prev.map((page) => {
        if (page.id !== currentPage.id) return page

        const lines = page.lines.slice()
        const lastLine = lines[lines.length - 1]
        if (!lastLine) return page

        lines[lines.length - 1] = {
          ...lastLine,
          points: lastLine.points.concat([point.x, point.y]),
        }

        return { ...page, lines }
      })
    )
  }

  function handleMouseUp() {
    if (isDrawing) {
      setPages((prev) => {
        saveHistory(prev)
        return prev
      })
    }
    setIsDrawing(false)
  }

  function addPage() {
    const page = createPage(`Page ${pages.length + 1}`)
    applyPagesUpdate((prev) => [...prev, page])
    setCurrentPageId(page.id)
    setSelectedImageId(null)
  }

  function renamePage(id, name) {
    applyPagesUpdate((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name } : p))
    )
  }

  function deletePage(id) {
    if (pages.length === 1) {
      alert('You need at least one page.')
      return
    }

    const nextPages = pages.filter((p) => p.id !== id)
    applyPagesUpdate(() => nextPages)

    if (currentPageId === id) {
      setCurrentPageId(nextPages[0].id)
    }

    setSelectedImageId(null)
  }

  function clearPage() {
    if (!currentPage) return
    updateCurrentPage((page) => ({ ...page, lines: [], images: [] }))
    setSelectedImageId(null)
  }

  function handleUndo() {
    if (historyStep <= 0) return
    const prevStep = historyStep - 1
    setHistoryStep(prevStep)
    setPages(clone(history[prevStep]))
    setSelectedImageId(null)
  }

  function downloadPNG() {
    const uri = stageRef.current.toDataURL({ pixelRatio: 2 })
    const link = document.createElement('a')
    link.download = `${currentPage?.name || 'whiteboard-page'}.png`
    link.href = uri
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  function updateImage(imageId, updates) {
    updateCurrentPage((page) => ({
      ...page,
      images: page.images.map((img) =>
        img.id === imageId ? { ...img, ...updates } : img
      ),
    }))
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>Whiteboard Notebook</h1>

        <button className="primary" onClick={addPage}>
          + New Page
        </button>

        <div className="pages">
          {pages.map((page) => (
            <div
              key={page.id}
              className={`pageCard ${page.id === currentPage?.id ? 'active' : ''}`}
            >
              <button className="pageName" onClick={() => setCurrentPageId(page.id)}>
                {page.name}
              </button>
              <div className="pageButtons">
                <button onClick={() => deletePage(page.id)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <main className="main">
        <div className="toolbar">
          <label>
            Page name
            <input
              type="text"
              value={currentPage?.name || ''}
              onChange={(e) => renamePage(currentPage.id, e.target.value)}
            />
          </label>

          <label>
            Tool
            <select value={tool} onChange={(e) => setTool(e.target.value)}>
              <option value="pen">Pen</option>
              <option value="eraser">Eraser</option>
            </select>
          </label>

          <label>
            Color
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              disabled={tool === 'eraser'}
            />
          </label>

          <label>
            Brush
            <input
              type="range"
              min="1"
              max="40"
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
            />
          </label>

          <button onClick={handleUndo} disabled={historyStep <= 0}>
            Undo
          </button>
          <button onClick={clearPage}>Clear Page</button>
          <button onClick={downloadPNG}>Download PNG</button>
        </div>

        <div className="notice">
          Choose Pen or Eraser. Press Ctrl+V to paste an image, then click it to move or resize it.
        </div>

        <div className="stageWrap">
          <Stage
            width={BOARD_WIDTH}
            height={BOARD_HEIGHT}
            ref={stageRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            className="stage"
          >
            <Layer listening={false}>
              <Rect
                x={0}
                y={0}
                width={BOARD_WIDTH}
                height={BOARD_HEIGHT}
                fill="white"
              />
            </Layer>

            <Layer>
              {currentPage?.lines.map((line) => (
                <Line
                  key={line.id}
                  points={line.points}
                  stroke={line.color}
                  strokeWidth={line.strokeWidth}
                  tension={0.4}
                  lineCap="round"
                  lineJoin="round"
                  globalCompositeOperation={
                    line.tool === 'eraser' ? 'destination-out' : 'source-over'
                  }
                />
              ))}
            </Layer>

            <Layer>
              {currentPage?.images.map((image) => (
                <EditableImage
                  key={image.id}
                  shapeProps={image}
                  isSelected={image.id === selectedImageId}
                  onSelect={() => setSelectedImageId(image.id)}
                  onChange={(attrs) => updateImage(image.id, attrs)}
                  imageRefs={imageRefs}
                />
              ))}

              <Transformer
                ref={transformerRef}
                boundBoxFunc={(oldBox, newBox) => {
                  if (newBox.width < 30 || newBox.height < 30) {
                    return oldBox
                  }
                  return newBox
                }}
              />
            </Layer>
          </Stage>
        </div>
      </main>
    </div>
  )
}