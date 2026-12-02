#target photoshop
#include "catalog-helpers.jsxinc"
/* Separate output folder; never writes back to originals. */
(function () {
    try {
        if (app.documents.length) throw new Error('Close open documents before running the batch.');
        var source = Folder.selectDialog('Select an input folder with PNG or JPEG images');
        if (!source) return;
        var parent = Folder.selectDialog('Select a parent folder for new output');
        if (!parent) return;
        var mode = prompt('Mode: resize, crop-right, both, or jpeg', 'resize');
        if (mode === null) return;
        var rawWidth = mode === 'jpeg' ? '1' : prompt('Output width in pixels', '');
        if (rawWidth === null) return;
        var rawPercent = mode === 'crop-right' || mode === 'both' ? prompt('Right-side percentage to keep', '') : '0';
        if (rawPercent === null) return;
        var outputWidth = Number(rawWidth), percent = Number(rawPercent);
        catalogImagePlan(100, 100, mode, outputWidth, percent);
        var files = source.getFiles(), jobs = [], checked = {};
        for (var i = 0; i < files.length; i++) {
            var f = files[i];
            if (!(f instanceof File) || f.alias || !/\.(png|jpe?g)$/i.test(f.name)) continue;
            var stem = catalogPortableStem(decodeURIComponent(f.name).replace(/\.[^.]+$/, ''));
            if (checked['$' + stem.toLowerCase()]) throw new Error('Use distinct portable image filenames.');
            checked['$' + stem.toLowerCase()] = true;
            jobs.push({input:f,stem:stem});
        }
        if (!jobs.length) throw new Error('No eligible images found.');
        var dest = new Folder(parent.absoluteURI + '/catalog-' + mode);
        if (dest.exists || new File(dest.absoluteURI).exists || !dest.create()) throw new Error('Select a parent without this output folder.');
        for (var j = 0; j < jobs.length; j++) {
            var doc = app.open(jobs[j].input);
            try {
                var plan = catalogImagePlan(doc.width.as('px'), doc.height.as('px'), mode, outputWidth, percent);
                for (var k = 0; k < plan.length; k++) {
                    var p = plan[k], copy = doc.duplicate();
                    try {
                        if (p.left) copy.crop([UnitValue(p.left,'px'),UnitValue(0,'px'),UnitValue(p.right,'px'),UnitValue(p.bottom,'px')]);
                        if (copy.width.as('px') !== p.width) copy.resizeImage(UnitValue(p.width,'px'),null,null,ResampleMethod.BICUBIC);
                        if (copy.mode !== DocumentMode.RGB) copy.changeMode(ChangeMode.RGB);
                        copy.bitsPerChannel = BitsPerChannelType.EIGHT;
                        var output = new File(dest.absoluteURI + '/' + jobs[j].stem + p.tag + (mode === 'jpeg' ? '.jpg' : '.png'));
                        if (output.exists) throw new Error('Output already exists.');
                        if (mode === 'jpeg') {
                            var jpeg = new JPEGSaveOptions(); jpeg.quality = 10;
                            copy.saveAs(output,jpeg,true,Extension.LOWERCASE);
                        } else copy.saveAs(output,new PNGSaveOptions(),true,Extension.LOWERCASE);
                    } finally { copy.close(SaveOptions.DONOTSAVECHANGES); }
                }
            } finally { doc.close(SaveOptions.DONOTSAVECHANGES); }
        }
        alert('Processed ' + jobs.length + ' input images.');
    } catch (e) { alert('Batch stopped: ' + e.message); }
}());
