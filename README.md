# Etch

Etch is a browser-based image annotator: arrows, boxes, callouts and text on
top of a photo, with HEIC support and direct shape manipulation. Nothing is
uploaded - it all runs on your device.

## 🌟 Features

### 📁 **Image Support**
- **Standard formats**: JPEG, PNG, GIF, WebP
- **HEIC/HEIF support**: iPhone photos work seamlessly
- **Automatic conversion**: HEIC files are converted to JPEG in your browser
- **Privacy-focused**: No files uploaded to servers
- **Flexible loading**: Open files, drag and drop, or paste from clipboard
- **Screen capture** (computer only): Capture opens the browser's share picker - pick a tab, a window or the whole screen and that moment is shown full-size: drag a box round the part you want (or press Enter for all of it, Esc to cancel) and that becomes the picture to annotate. A whole screen counts down 3 seconds first, so you can bring up what you meant. Phones and tablets cannot capture the screen from a browser, so the button is not shown there
- **Earlier images**: The last 10 images you replaced are kept with their drawings; with a mouse, move to the bottom of the canvas for a strip of thumbnails (the wheel scrolls it, a click goes to that image); on touch, long-press the canvas and pick Previous image / Next image

### 🎨 **Drawing Tools**
- **Rectangle**: Click and drag to draw rectangles
- **Ellipse**: Click and drag to draw circles/ovals
- **Arrow**: Click and drag to draw arrows with arrowheads
- **Text**: Click anywhere to add text annotations

### 📄 **Page Edges**
- **Tear**: Rip the top, bottom or either side of the picture for a torn-paper look
- **Any combination**: Tear one edge or all four; tap an edge again to mend it
- **Depth**: Drag an edge inwards, or use the slider, to set how far the rip bites
- **Again**: Not happy with the rip? Tear it again for a different one
- **Transparent**: What the tear takes is gone from the saved PNG too, so it drops
  onto a slide or a document as paper would

### ✨ **Selection & Manipulation**
- **Select tool**: Click to select shapes
- **Drag & drop**: Move selected shapes by dragging
- **Rotation handles**: Rotate shapes and text with the green handle
- **Text while typing**: drag the grips on either side of the box to change its width, and type an angle in the box beside Cancel and Done
- **Text background**: Fill and the fill colour work on text as on boxes and callouts
- **Boxes that fit**: a callout or text box put down with a tap fits its words as you type, up to its full width, then wraps; a width you drag out or set with a grip is kept
- **Shape cycling**: Click multiple times on overlapping shapes to cycle through them
- **Smart selection**: Drag to move, click to cycle

### ⌨️ **Keyboard Shortcuts**
- **Ctrl+Z (or Cmd+Z)**: Undo last action
- **Ctrl+V (or Cmd+V)**: Paste image from clipboard
- **Delete/Backspace**: Delete selected shape
- **Escape**: Deselect current shape

### 🛠️ **Tools & Controls**
- **Color picker**: Choose any color for your annotations
- **Size slider**: Adjust line thickness (1-20px)
- **Undo button**: Remove last shape added
- **Delete button**: Remove selected shape
- **Clear button**: Remove all annotations (keeps image)
- **Download**: Save your edited image as PNG

## 🚀 Getting Started

### **Loading Images**

You can load images in three convenient ways:

#### **Method 1: Click to Open**
1. Click the "Open" button in the File section
2. Select any image file (JPEG, PNG, GIF, WebP, HEIC)
3. The image will load and scale to fit the canvas

#### **Method 2: Drag and Drop**
1. Drag an image file from your file explorer
2. Drop it anywhere on the canvas area
3. The image will be loaded automatically
4. Visual feedback shows a blue dashed border when dragging over the canvas

#### **Method 3: Copy and Paste**
1. Copy an image to your clipboard (from another application or file)
2. Click on the editor window to focus it
3. Press **Ctrl+V** (or **Cmd+V** on Mac) to paste
4. The image will be loaded automatically

**Note:** For HEIC files, conversion to JPEG happens automatically in all methods

### **Adding Annotations**
1. **Select a tool** from the toolbar:
   - **Select**: For moving and editing existing shapes
   - **Rectangle**: Draw rectangles
   - **Ellipse**: Draw circles/ovals
   - **Arrow**: Draw arrows
   - **Text**: Add text labels

2. **Choose your settings**:
   - Pick a color using the color picker
   - Adjust line thickness with the size slider

3. **Draw your shapes**:
   - **Rectangle/Ellipse/Arrow**: Click and drag to draw
   - **Text**: Click where you want text, then type in the prompt

### **Editing Shapes**

#### **Selecting Shapes**
- Click on any shape to select it
- Selected shapes show with a green dashed border
- If shapes overlap, click multiple times to cycle through them

#### **Moving Shapes**
- Select a shape, then drag it to move
- The shape follows your mouse cursor

#### **Rotating Shapes**
- Select a shape to see the green rotation handle
- Drag the green handle to rotate the shape
- A dashed line shows the rotation center

#### **Deleting Shapes**
- Select a shape, then press **Delete** or **Backspace**
- Or use the **Delete** button in the toolbar

### **Managing Your Work**
- **Undo**: Press **Ctrl+Z** or use the **Undo** button
- **Clear**: Use the **Clear** button to remove all annotations
- **Download**: Click **Download** to save your work as a PNG file

## 🎯 **Pro Tips**

### **Working with Overlapping Shapes**
- **First click**: Selects the topmost shape
- **Subsequent clicks**: Cycle through all shapes at that point
- **Drag to move**: If you drag after clicking, it moves the shape instead of cycling

### **HEIC Files**
- **iPhone photos**: Work perfectly - just select and load
- **Automatic conversion**: Happens in your browser, no upload needed
- **Quality**: High-quality JPEG conversion
- **Troubleshooting**: If HEIC doesn't work, try refreshing the page

### **Keyboard Workflow**
1. **Ctrl+Z**: Undo mistakes quickly
2. **Delete**: Remove unwanted shapes
3. **Click + Drag**: Move shapes precisely
4. **Click + Click**: Cycle through overlapping shapes

### **Responsive Design**
- **Full height**: Editor uses most of your screen
- **Auto-resize**: Canvas adjusts to your window size
- **Mobile-friendly**: Works on tablets and phones

## 🔧 **Technical Details**

### **Browser Compatibility**
- **Chrome**: Full support
- **Firefox**: Full support
- **Safari**: Full support
- **Edge**: Full support
- **Mobile browsers**: Works on iOS Safari and Chrome Mobile

### **HEIC Support**
- Uses the `heic-to` library for client-side conversion
- No server processing required
- Maintains image quality during conversion

### **Canvas Features**
- **Responsive scaling**: Images automatically fit the canvas
- **Coordinate conversion**: Handles different screen densities
- **Smooth drawing**: Real-time preview while drawing

## 🐛 **Troubleshooting**

### **HEIC Files Not Loading**
1. **Refresh the page** and try again
2. **Check JavaScript**: Make sure JavaScript is enabled
3. **Try a different file**: Some HEIC files may be corrupted
4. **Use a modern browser**: Chrome, Firefox, Safari, or Edge

### **Shapes Not Selecting**
1. **Make sure you're in Select mode** (first radio button)
2. **Click directly on the shape** (not the background)
3. **Try clicking multiple times** if shapes overlap

### **Rotation Not Working**
1. **Select the shape first** (green border should appear)
2. **Look for the green handle** (small circle with dashed line)
3. **Drag the handle** to rotate

### **Download Not Working**
1. **Check browser permissions** for file downloads
2. **Try a different browser** if the issue persists
3. **Make sure you have an image loaded**

## 📝 **File Structure**
```
etch/
├── index.html          # Main application file
└── README.md          # This file
```

## 🎨 **Customization**

The editor is built as a single HTML file with embedded CSS and JavaScript. To customize:

- **Colors**: Modify the CSS variables in the `<style>` section
- **Tools**: Add new drawing tools in the JavaScript section
- **Shortcuts**: Modify the keyboard event handlers
- **UI**: Adjust the HTML structure and CSS styling

## 📄 **License**

Etch is open source. Feel free to use, modify, and distribute as needed.

---

**Happy editing!** 🎨✨
