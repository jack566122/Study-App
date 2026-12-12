exports.chooseGeometryTool=async(page,root,name)=>{
 const picker=root.getByRole('region',{name:'选择构造工具',exact:true});
 if(!await picker.isVisible())await root.getByRole('button',{name:'构造工具',exact:true}).click();
 await picker.getByRole('button',{name,exact:true}).click();
};
