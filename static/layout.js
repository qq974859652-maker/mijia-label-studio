'use strict';
// Measure printable objects in document coordinates, including nested groups and selections.
function contentBounds(objects) {
  let result=null;
  function visit(items) {
    for(const object of items) {
      if(object.visible===false||object.opacity===0||object.excludeFromExport)continue;
      if(object.type==='group'){visit(object.getObjects());continue;}
      const matrix=object.calcTransformMatrix(),stroke=object.stroke?object.strokeWidth||0:0;
      const halfWidth=(object.width+stroke)/2,halfHeight=(object.height+stroke)/2;
      for(const [x,y] of [[-halfWidth,-halfHeight],[halfWidth,-halfHeight],[-halfWidth,halfHeight],[halfWidth,halfHeight]]) {
        const p=fabric.util.transformPoint(new fabric.Point(x,y),matrix);
        if(!result)result={left:p.x,top:p.y,right:p.x,bottom:p.y};
        else {result.left=Math.min(result.left,p.x);result.top=Math.min(result.top,p.y);result.right=Math.max(result.right,p.x);result.bottom=Math.max(result.bottom,p.y);}
      }
    }
  }
  visit(objects);return result;
}
function autoLabelLength(objects,padding=2) {
  const box=contentBounds(objects);
  // Keep the user's origin and spacing; only remove unused trailing paper, never scale objects.
  return Math.min(150,Math.max(10,Math.ceil((box?.right||0)+padding*8)/8));
}
